package huffman;

import com.sun.net.httpserver.Headers;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.URLDecoder;
import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.Executors;

/**
 * Lightweight local HTTP server exposing the existing {@link HuffmanService} engine
 * to the web frontend without altering any existing CLI, GUI, or compression logic.
 *
 * Uses only the standard JDK {@code com.sun.net.httpserver.HttpServer} (zero external dependencies).
 */
public final class WebServer {

    private static final int DEFAULT_PORT = 8080;
    private static final int MAX_UPLOAD_BYTES = 16 * 1024 * 1024; // 16 MB safety guard
    private static final int MAX_ANALYZE_BYTES = 512 * 1024;     // 512 KB for live educational preview
    private static final int MAX_TREE_NODES = 512;

    private static final Map<String, String> SAMPLE_DESCRIPTIONS = new LinkedHashMap<>();

    static {
        SAMPLE_DESCRIPTIONS.put("input.txt", "Short 4-sentence overview of Huffman coding");
        SAMPLE_DESCRIPTIONS.put("natural_input.txt", "Authentic English prose (Arthur Conan Doyle)");
        SAMPLE_DESCRIPTIONS.put("big_input.txt", "Synthetic stress-test file exercising 3-byte varints");
    }

    private final Path webRoot;
    private final Path projectRoot;
    private final HuffmanService service = HuffmanService.INSTANCE;

    public WebServer(Path projectRoot) {
        this.projectRoot = projectRoot.toAbsolutePath().normalize();
        this.webRoot = this.projectRoot.resolve("web").normalize();
    }

    public static void main(String[] args) {
        int port = resolvePort(args);
        Path root = Path.of("").toAbsolutePath().normalize();
        WebServer app = new WebServer(root);

        try {
            app.start(port);
        } catch (IOException e) {
            System.err.println("Failed to start Huffman Compressor Web Server on port " + port + ": " + e.getMessage());
            System.exit(1);
        }
    }

    private static int resolvePort(String[] args) {
        if (args != null && args.length > 0) {
            try {
                int parsed = Integer.parseInt(args[0].trim());
                if (parsed > 0 && parsed <= 65535) {
                    return parsed;
                }
            } catch (NumberFormatException ignored) {
                System.err.println("Invalid port argument '" + args[0] + "', falling back to default.");
            }
        }
        String envPort = System.getenv("PORT");
        if (envPort != null && !envPort.isBlank()) {
            try {
                int parsed = Integer.parseInt(envPort.trim());
                if (parsed > 0 && parsed <= 65535) {
                    return parsed;
                }
            } catch (NumberFormatException ignored) {
                // Ignore invalid environment variable and use default
            }
        }
        return DEFAULT_PORT;
    }

    public void start(int port) throws IOException {
        if (!Files.isDirectory(webRoot)) {
            throw new IOException("Frontend directory not found at: " + webRoot);
        }

        InetSocketAddress address = new InetSocketAddress(InetAddress.getByName("127.0.0.1"), port);
        HttpServer server = HttpServer.create(address, 0);
        server.setExecutor(Executors.newFixedThreadPool(8));

        server.createContext("/api/health", this::handleHealth);
        server.createContext("/api/samples/load", this::handleSampleLoad);
        server.createContext("/api/samples", this::handleSamplesList);
        server.createContext("/api/compress", this::handleCompress);
        server.createContext("/api/decompress", this::handleDecompress);
        server.createContext("/api/analyze", this::handleAnalyze);
        server.createContext("/", this::handleStatic);

        server.start();
        System.out.println("=================================================");
        System.out.println("  Huffman Compressor Web Server running");
        System.out.println("  URL: http://127.0.0.1:" + port);
        System.out.println("  Web Root: " + webRoot);
        System.out.println("  Press Ctrl+C to stop.");
        System.out.println("=================================================");
    }

    // =========================================================================
    // API HANDLERS
    // =========================================================================

    private void handleHealth(HttpExchange exchange) throws IOException {
        if (!"GET".equalsIgnoreCase(exchange.getRequestMethod())) {
            sendJsonError(exchange, 405, "Method not allowed. Use GET.");
            return;
        }
        StringBuilder sb = new StringBuilder();
        sb.append("{");
        sb.append("\"status\":\"ok\",");
        sb.append("\"engine\":").append(jsonString("HuffmanService (Java " + System.getProperty("java.version") + ")")).append(",");
        sb.append("\"maxUploadBytes\":").append(MAX_UPLOAD_BYTES);
        sb.append("}");
        sendJson(exchange, 200, sb.toString());
    }

    private void handleSamplesList(HttpExchange exchange) throws IOException {
        if (!"GET".equalsIgnoreCase(exchange.getRequestMethod())) {
            sendJsonError(exchange, 405, "Method not allowed. Use GET.");
            return;
        }
        StringBuilder sb = new StringBuilder();
        sb.append("{\"samples\":[");
        boolean first = true;
        for (Map.Entry<String, String> entry : SAMPLE_DESCRIPTIONS.entrySet()) {
            String filename = entry.getKey();
            Path samplePath = projectRoot.resolve(filename).normalize();
            if (!samplePath.startsWith(projectRoot) || !Files.isRegularFile(samplePath)) {
                continue;
            }
            long size = Files.size(samplePath);
            if (!first) {
                sb.append(",");
            }
            first = false;
            sb.append("{");
            sb.append("\"name\":").append(jsonString(filename)).append(",");
            sb.append("\"description\":").append(jsonString(entry.getValue())).append(",");
            sb.append("\"sizeBytes\":").append(size);
            sb.append("}");
        }
        sb.append("]}");
        sendJson(exchange, 200, sb.toString());
    }

    private void handleSampleLoad(HttpExchange exchange) throws IOException {
        if (!"GET".equalsIgnoreCase(exchange.getRequestMethod())) {
            sendJsonError(exchange, 405, "Method not allowed. Use GET.");
            return;
        }
        String query = exchange.getRequestURI().getRawQuery();
        String requestedName = extractQueryParam(query, "name");
        if (requestedName == null || !SAMPLE_DESCRIPTIONS.containsKey(requestedName)) {
            sendJsonError(exchange, 404, "Requested sample file is not in the allowlist.");
            return;
        }
        Path samplePath = projectRoot.resolve(requestedName).normalize();
        if (!samplePath.startsWith(projectRoot) || !Files.isRegularFile(samplePath)) {
            sendJsonError(exchange, 404, "Sample file not found on disk: " + requestedName);
            return;
        }

        String content = Files.readString(samplePath, StandardCharsets.UTF_8);
        long size = Files.size(samplePath);
        StringBuilder sb = new StringBuilder();
        sb.append("{");
        sb.append("\"name\":").append(jsonString(requestedName)).append(",");
        sb.append("\"description\":").append(jsonString(SAMPLE_DESCRIPTIONS.get(requestedName))).append(",");
        sb.append("\"sizeBytes\":").append(size).append(",");
        sb.append("\"text\":").append(jsonString(content));
        sb.append("}");
        sendJson(exchange, 200, sb.toString());
    }

    private void handleCompress(HttpExchange exchange) throws IOException {
        if (!"POST".equalsIgnoreCase(exchange.getRequestMethod())) {
            sendJsonError(exchange, 405, "Method not allowed. Use POST.");
            return;
        }

        String rawFilename = sanitizeFilename(decodeHeaderFilename(exchange.getRequestHeaders().getFirst("X-Filename")), "input.txt");
        if (rawFilename.toLowerCase(Locale.ROOT).endsWith(".huff")) {
            sendJsonError(exchange, 400, "This is already a .huff compressed file. Switch to the Decompress workspace to restore it.");
            return;
        }

        byte[] inputBytes;
        try {
            inputBytes = readBoundedBody(exchange.getRequestBody(), MAX_UPLOAD_BYTES);
        } catch (PayloadTooLargeException e) {
            sendJsonError(exchange, 413, e.getMessage());
            return;
        }

        String text;
        try {
            text = decodeStrictUtf8(inputBytes);
        } catch (CharacterCodingException e) {
            sendJsonError(exchange, 400, "The uploaded file contains non-UTF-8 binary data. Huffman Compressor supports UTF-8 plain text files (e.g., .txt, .md, .csv, .json, .log, or source code).");
            return;
        }

        long startNs = System.nanoTime();
        HuffmanResult result;
        try {
            result = service.compress(text);
        } catch (HuffmanException e) {
            sendJsonError(exchange, 400, "Compression failed: " + e.getMessage());
            return;
        } catch (RuntimeException e) {
            sendJsonError(exchange, 500, "Unexpected engine error during compression: " + e.getMessage());
            return;
        }
        double elapsedMs = (System.nanoTime() - startNs) / 1_000_000.0;

        String compressedFilename = deriveCompressedFilename(rawFilename);
        String json = buildCompressionResponseJson(rawFilename, compressedFilename, text, result, elapsedMs, true);
        sendJson(exchange, 200, json);
    }

    private void handleDecompress(HttpExchange exchange) throws IOException {
        if (!"POST".equalsIgnoreCase(exchange.getRequestMethod())) {
            sendJsonError(exchange, 405, "Method not allowed. Use POST.");
            return;
        }

        String rawFilename = sanitizeFilename(decodeHeaderFilename(exchange.getRequestHeaders().getFirst("X-Filename")), "compressed.huff");

        byte[] huffBytes;
        try {
            huffBytes = readBoundedBody(exchange.getRequestBody(), MAX_UPLOAD_BYTES);
        } catch (PayloadTooLargeException e) {
            sendJsonError(exchange, 413, e.getMessage());
            return;
        }

        if (huffBytes.length == 0) {
            sendJsonError(exchange, 400, "Uploaded file is empty (0 bytes). A valid .huff file requires at least a 1-byte mode flag.");
            return;
        }

        long startNs = System.nanoTime();
        HuffmanResult result;
        try {
            result = service.decompressWithResult(huffBytes);
        } catch (HuffmanException e) {
            sendJsonError(exchange, 400, e.getMessage());
            return;
        } catch (RuntimeException e) {
            sendJsonError(exchange, 500, "Unexpected engine error during decompression: " + e.getMessage());
            return;
        }
        double elapsedMs = (System.nanoTime() - startNs) / 1_000_000.0;

        String restoredFilename = deriveRestoredFilename(rawFilename);
        String json = buildDecompressionResponseJson(rawFilename, restoredFilename, result, elapsedMs);
        sendJson(exchange, 200, json);
    }

    private void handleAnalyze(HttpExchange exchange) throws IOException {
        if (!"POST".equalsIgnoreCase(exchange.getRequestMethod())) {
            sendJsonError(exchange, 405, "Method not allowed. Use POST.");
            return;
        }

        byte[] inputBytes;
        try {
            inputBytes = readBoundedBody(exchange.getRequestBody(), MAX_ANALYZE_BYTES);
        } catch (PayloadTooLargeException e) {
            sendJsonError(exchange, 413, "Interactive analyzer input is limited to 512 KB.");
            return;
        }

        String text;
        try {
            text = decodeStrictUtf8(inputBytes);
        } catch (CharacterCodingException e) {
            sendJsonError(exchange, 400, "Input text must be valid UTF-8.");
            return;
        }

        long startNs = System.nanoTime();
        HuffmanResult result = service.analyze(text);
        double elapsedMs = (System.nanoTime() - startNs) / 1_000_000.0;

        String json = buildCompressionResponseJson("preview.txt", "preview.huff", text, result, elapsedMs, false);
        sendJson(exchange, 200, json);
    }

    // =========================================================================
    // STATIC FILE SERVER
    // =========================================================================

    private void handleStatic(HttpExchange exchange) throws IOException {
        String method = exchange.getRequestMethod();
        if (!"GET".equalsIgnoreCase(method) && !"HEAD".equalsIgnoreCase(method)) {
            sendText(exchange, 405, "Method Not Allowed", "text/plain; charset=utf-8");
            return;
        }

        String rawPath = exchange.getRequestURI().getPath();
        if (rawPath == null || rawPath.isEmpty() || "/".equals(rawPath)) {
            rawPath = "/index.html";
        }

        String relative = rawPath.startsWith("/") ? rawPath.substring(1) : rawPath;
        Path target = webRoot.resolve(relative).normalize();
        if (!target.startsWith(webRoot)) {
            sendText(exchange, 403, "Forbidden", "text/plain; charset=utf-8");
            return;
        }

        if (Files.isDirectory(target)) {
            target = target.resolve("index.html").normalize();
            if (!target.startsWith(webRoot)) {
                sendText(exchange, 403, "Forbidden", "text/plain; charset=utf-8");
                return;
            }
        }

        if (!Files.isRegularFile(target)) {
            sendText(exchange, 404, "Not Found", "text/plain; charset=utf-8");
            return;
        }

        byte[] content = Files.readAllBytes(target);
        Headers headers = exchange.getResponseHeaders();
        headers.set("Content-Type", detectContentType(target.getFileName().toString()));
        headers.set("Cache-Control", "no-store");
        headers.set("X-Content-Type-Options", "nosniff");

        if ("HEAD".equalsIgnoreCase(method)) {
            exchange.sendResponseHeaders(200, -1);
        } else {
            exchange.sendResponseHeaders(200, content.length);
            try (OutputStream os = exchange.getResponseBody()) {
                os.write(content);
            }
        }
    }

    // =========================================================================
    // JSON SERIALIZATION HELPERS
    // =========================================================================

    private String buildCompressionResponseJson(
            String filename,
            String compressedFilename,
            String text,
            HuffmanResult result,
            double elapsedMs,
            boolean includeBinary
    ) {
        StringBuilder sb = new StringBuilder(4096);
        sb.append("{");
        sb.append("\"filename\":").append(jsonString(filename)).append(",");
        sb.append("\"compressedFilename\":").append(jsonString(compressedFilename)).append(",");
        sb.append("\"originalSize\":").append(result.getOriginalSize()).append(",");
        sb.append("\"compressedSize\":").append(result.getCompressedSize()).append(",");
        sb.append("\"headerSize\":").append(result.getHeaderSize()).append(",");
        sb.append("\"payloadSize\":").append(result.getPayloadSize()).append(",");
        sb.append("\"mode\":").append(result.getMode()).append(",");
        sb.append("\"modeLabel\":").append(jsonString(modeLabel(result.getMode()))).append(",");
        sb.append("\"compressionRatio\":").append(formatFiniteDouble(result.getCompressionRatio())).append(",");
        sb.append("\"spaceSavedPercentage\":").append(formatFiniteDouble(result.getSpaceSavedPercentage())).append(",");
        sb.append("\"roundTripVerified\":").append(result.isRoundTripVerified()).append(",");
        sb.append("\"processingTimeMs\":").append(String.format(Locale.ROOT, "%.3f", elapsedMs)).append(",");
        sb.append("\"totalCharacters\":").append(text.length()).append(",");
        sb.append("\"uniqueCharacters\":").append(result.getFrequencyMap().size()).append(",");

        if (includeBinary) {
            byte[] compressedBytes = result.getCompressedBytes();
            sb.append("\"compressedBase64\":").append(jsonString(Base64.getEncoder().encodeToString(compressedBytes))).append(",");
            sb.append("\"hexPreview\":").append(jsonString(buildHexPreview(compressedBytes, 64))).append(",");
        }

        BitPreview bitPreview = buildBitPreview(text, result.getCodeMap(), 256);
        sb.append("\"totalEncodedBits\":").append(bitPreview.totalBits).append(",");
        sb.append("\"bitPreview\":").append(jsonString(bitPreview.preview)).append(",");
        sb.append("\"bitPreviewTruncated\":").append(bitPreview.truncated).append(",");

        appendFrequenciesJson(sb, result.getFrequencyMap(), result.getCodeMap(), text.length());
        sb.append(",");
        appendTreeJson(sb, result.getTreeRoot());
        sb.append("}");
        return sb.toString();
    }

    private String buildDecompressionResponseJson(
            String filename,
            String restoredFilename,
            HuffmanResult result,
            double elapsedMs
    ) {
        String restoredText = result.getOriginalText();
        StringBuilder sb = new StringBuilder(4096);
        sb.append("{");
        sb.append("\"filename\":").append(jsonString(filename)).append(",");
        sb.append("\"restoredFilename\":").append(jsonString(restoredFilename)).append(",");
        sb.append("\"compressedSize\":").append(result.getCompressedSize()).append(",");
        sb.append("\"restoredSize\":").append(result.getOriginalSize()).append(",");
        sb.append("\"headerSize\":").append(result.getHeaderSize()).append(",");
        sb.append("\"payloadSize\":").append(result.getPayloadSize()).append(",");
        sb.append("\"mode\":").append(result.getMode()).append(",");
        sb.append("\"modeLabel\":").append(jsonString(modeLabel(result.getMode()))).append(",");
        sb.append("\"compressionRatio\":").append(formatFiniteDouble(result.getCompressionRatio())).append(",");
        sb.append("\"spaceSavedPercentage\":").append(formatFiniteDouble(result.getSpaceSavedPercentage())).append(",");
        sb.append("\"roundTripVerified\":").append(result.isRoundTripVerified()).append(",");
        sb.append("\"processingTimeMs\":").append(String.format(Locale.ROOT, "%.3f", elapsedMs)).append(",");
        sb.append("\"totalCharacters\":").append(restoredText.length()).append(",");
        sb.append("\"uniqueCharacters\":").append(result.getFrequencyMap().size()).append(",");
        sb.append("\"restoredText\":").append(jsonString(restoredText)).append(",");
        appendFrequenciesJson(sb, result.getFrequencyMap(), result.getCodeMap(), restoredText.length());
        sb.append(",");
        appendTreeJson(sb, result.getTreeRoot());
        sb.append("}");
        return sb.toString();
    }

    private void appendFrequenciesJson(
            StringBuilder sb,
            Map<Character, Integer> frequencies,
            Map<Character, String> codeMap,
            int totalChars
    ) {
        List<Map.Entry<Character, Integer>> sorted = new ArrayList<>(frequencies.entrySet());
        sorted.sort(
                Comparator.<Map.Entry<Character, Integer>>comparingInt(Map.Entry::getValue).reversed()
                        .thenComparing(Map.Entry::getKey)
        );

        sb.append("\"frequencies\":[");
        for (int i = 0; i < sorted.size(); i++) {
            Map.Entry<Character, Integer> entry = sorted.get(i);
            char c = entry.getKey();
            int count = entry.getValue();
            double pct = totalChars > 0 ? (count * 100.0 / totalChars) : 0.0;
            String code = codeMap.getOrDefault(c, "");
            if (i > 0) {
                sb.append(",");
            }
            sb.append("{");
            sb.append("\"charCode\":").append((int) c).append(",");
            sb.append("\"rawChar\":").append(jsonString(String.valueOf(c))).append(",");
            sb.append("\"displayChar\":").append(jsonString(formatDisplayChar(c))).append(",");
            sb.append("\"count\":").append(count).append(",");
            sb.append("\"percentage\":").append(String.format(Locale.ROOT, "%.2f", pct)).append(",");
            sb.append("\"code\":").append(jsonString(code)).append(",");
            sb.append("\"codeLength\":").append(code.length());
            sb.append("}");
        }
        sb.append("]");
    }

    private void appendTreeJson(StringBuilder sb, HuffmanNode root) {
        int totalNodes = countNodes(root);
        boolean truncated = totalNodes > MAX_TREE_NODES;
        sb.append("\"treeNodeCount\":").append(totalNodes).append(",");
        sb.append("\"treeTruncated\":").append(truncated).append(",");
        sb.append("\"tree\":");
        if (root == null || truncated) {
            sb.append("null");
        } else {
            serializeNode(sb, root);
        }
    }

    private void serializeNode(StringBuilder sb, HuffmanNode node) {
        sb.append("{");
        sb.append("\"freq\":").append(node.getFrequency()).append(",");
        sb.append("\"isLeaf\":").append(node.isLeaf()).append(",");
        Character ch = node.getCharacter();
        if (ch != null) {
            sb.append("\"charCode\":").append((int) ch).append(",");
            sb.append("\"displayChar\":").append(jsonString(formatDisplayChar(ch))).append(",");
        } else {
            sb.append("\"charCode\":null,\"displayChar\":null,");
        }
        sb.append("\"left\":");
        if (node.getLeft() != null) {
            serializeNode(sb, node.getLeft());
        } else {
            sb.append("null");
        }
        sb.append(",\"right\":");
        if (node.getRight() != null) {
            serializeNode(sb, node.getRight());
        } else {
            sb.append("null");
        }
        sb.append("}");
    }

    private static int countNodes(HuffmanNode node) {
        if (node == null) {
            return 0;
        }
        return 1 + countNodes(node.getLeft()) + countNodes(node.getRight());
    }

    // =========================================================================
    // LOW-LEVEL UTILITIES
    // =========================================================================

    private static String formatDisplayChar(char c) {
        if (c == '\n' || c == '\r' || c == '\t' || c == ' ') {
            return FrequencyCounter.formatChar(c);
        }
        if (c < 0x20 || c == 0x7F) {
            return String.format(Locale.ROOT, "0x%02X", (int) c);
        }
        return FrequencyCounter.formatChar(c);
    }

    private static String modeLabel(byte mode) {
        return (mode == FileHandler.MODE_HUFFMAN)
                ? "Huffman Mode (Flag 1)"
                : "Stored Mode (Flag 0)";
    }

    private static String deriveCompressedFilename(String filename) {
        if (filename.toLowerCase(Locale.ROOT).endsWith(".txt") && filename.length() > 4) {
            return filename.substring(0, filename.length() - 4) + ".huff";
        }
        return filename + ".huff";
    }

    private static String deriveRestoredFilename(String filename) {
        if (filename.toLowerCase(Locale.ROOT).endsWith(".huff") && filename.length() > 5) {
            return filename.substring(0, filename.length() - 5) + "_restored.txt";
        }
        return filename + "_restored.txt";
    }

    private static String buildHexPreview(byte[] bytes, int maxBytes) {
        if (bytes == null || bytes.length == 0) {
            return "";
        }
        int limit = Math.min(bytes.length, maxBytes);
        StringBuilder sb = new StringBuilder(limit * 3);
        for (int i = 0; i < limit; i++) {
            if (i > 0) {
                sb.append(' ');
            }
            sb.append(String.format(Locale.ROOT, "%02X", bytes[i] & 0xFF));
        }
        if (bytes.length > maxBytes) {
            sb.append(" ...");
        }
        return sb.toString();
    }

    private record BitPreview(String preview, long totalBits, boolean truncated) {}

    private static BitPreview buildBitPreview(String text, Map<Character, String> codeMap, int maxBits) {
        if (text == null || text.isEmpty() || codeMap == null || codeMap.isEmpty()) {
            return new BitPreview("", 0, false);
        }
        long totalBits = 0;
        StringBuilder preview = new StringBuilder(maxBits);
        for (int i = 0; i < text.length(); i++) {
            String code = codeMap.get(text.charAt(i));
            if (code != null) {
                totalBits += code.length();
                if (preview.length() < maxBits) {
                    int remaining = maxBits - preview.length();
                    if (code.length() <= remaining) {
                        preview.append(code);
                    } else {
                        preview.append(code, 0, remaining);
                    }
                }
            }
        }
        boolean truncated = totalBits > maxBits;
        return new BitPreview(preview.toString(), totalBits, truncated);
    }

    private static String decodeStrictUtf8(byte[] bytes) throws CharacterCodingException {
        return StandardCharsets.UTF_8.newDecoder()
                .onMalformedInput(CodingErrorAction.REPORT)
                .onUnmappableCharacter(CodingErrorAction.REPORT)
                .decode(ByteBuffer.wrap(bytes))
                .toString();
    }

    private static byte[] readBoundedBody(InputStream in, int maxBytes) throws IOException, PayloadTooLargeException {
        ByteArrayOutputStream baos = new ByteArrayOutputStream();
        byte[] buffer = new byte[8192];
        int total = 0;
        int read;
        while ((read = in.read(buffer)) != -1) {
            total += read;
            if (total > maxBytes) {
                throw new PayloadTooLargeException("Input exceeds maximum allowed size of " + (maxBytes / (1024 * 1024)) + " MB.");
            }
            baos.write(buffer, 0, read);
        }
        return baos.toByteArray();
    }

    private static String decodeHeaderFilename(String headerVal) {
        if (headerVal == null || headerVal.isBlank()) {
            return null;
        }
        try {
            return URLDecoder.decode(headerVal, StandardCharsets.UTF_8);
        } catch (IllegalArgumentException e) {
            return headerVal;
        }
    }

    private static String sanitizeFilename(String raw, String fallback) {
        if (raw == null || raw.isBlank()) {
            return fallback;
        }
        String normalized = raw.replace('\\', '/');
        int slash = normalized.lastIndexOf('/');
        String base = (slash >= 0) ? normalized.substring(slash + 1) : normalized;
        base = base.replaceAll("[\\r\\n\\t\\x00]", "").trim();
        return base.isEmpty() ? fallback : base;
    }

    private static String extractQueryParam(String query, String key) {
        if (query == null || query.isEmpty()) {
            return null;
        }
        for (String pair : query.split("&")) {
            int idx = pair.indexOf('=');
            if (idx > 0) {
                String k = URLDecoder.decode(pair.substring(0, idx), StandardCharsets.UTF_8);
                if (key.equals(k)) {
                    return URLDecoder.decode(pair.substring(idx + 1), StandardCharsets.UTF_8);
                }
            }
        }
        return null;
    }

    private static String detectContentType(String filename) {
        String lower = filename.toLowerCase(Locale.ROOT);
        if (lower.endsWith(".html")) return "text/html; charset=utf-8";
        if (lower.endsWith(".css")) return "text/css; charset=utf-8";
        if (lower.endsWith(".js") || lower.endsWith(".mjs")) return "application/javascript; charset=utf-8";
        if (lower.endsWith(".svg")) return "image/svg+xml";
        if (lower.endsWith(".json")) return "application/json; charset=utf-8";
        if (lower.endsWith(".png")) return "image/png";
        if (lower.endsWith(".ico")) return "image/x-icon";
        if (lower.endsWith(".txt")) return "text/plain; charset=utf-8";
        return "application/octet-stream";
    }

    private static String formatFiniteDouble(double value) {
        if (!Double.isFinite(value)) {
            return "0.0";
        }
        return String.format(Locale.ROOT, "%.6f", value);
    }

    private static String jsonString(String value) {
        if (value == null) {
            return "null";
        }
        StringBuilder sb = new StringBuilder(value.length() + 16);
        sb.append('"');
        for (int i = 0; i < value.length(); i++) {
            char c = value.charAt(i);
            switch (c) {
                case '"' -> sb.append("\\\"");
                case '\\' -> sb.append("\\\\");
                case '\b' -> sb.append("\\b");
                case '\f' -> sb.append("\\f");
                case '\n' -> sb.append("\\n");
                case '\r' -> sb.append("\\r");
                case '\t' -> sb.append("\\t");
                default -> {
                    if (c < 0x20) {
                        sb.append(String.format(Locale.ROOT, "\\u%04x", (int) c));
                    } else {
                        sb.append(c);
                    }
                }
            }
        }
        sb.append('"');
        return sb.toString();
    }

    private void sendJson(HttpExchange exchange, int status, String json) throws IOException {
        byte[] bytes = json.getBytes(StandardCharsets.UTF_8);
        Headers headers = exchange.getResponseHeaders();
        headers.set("Content-Type", "application/json; charset=utf-8");
        headers.set("Cache-Control", "no-store");
        headers.set("X-Content-Type-Options", "nosniff");
        exchange.sendResponseHeaders(status, bytes.length);
        try (OutputStream os = exchange.getResponseBody()) {
            os.write(bytes);
        }
    }

    private void sendJsonError(HttpExchange exchange, int status, String message) throws IOException {
        sendJson(exchange, status, "{\"error\":" + jsonString(message) + "}");
    }

    private void sendText(HttpExchange exchange, int status, String text, String contentType) throws IOException {
        byte[] bytes = text.getBytes(StandardCharsets.UTF_8);
        Headers headers = exchange.getResponseHeaders();
        headers.set("Content-Type", contentType);
        headers.set("Cache-Control", "no-store");
        exchange.sendResponseHeaders(status, bytes.length);
        try (OutputStream os = exchange.getResponseBody()) {
            os.write(bytes);
        }
    }

    private static final class PayloadTooLargeException extends Exception {
        private static final long serialVersionUID = 1L;

        PayloadTooLargeException(String message) {
            super(message);
        }
    }
}
