package com.example.dropbox.service;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Service;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.multipart.MultipartFile;

import java.io.File;
import java.io.IOException;
import java.io.RandomAccessFile;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.Arrays;
import java.util.List;
import java.util.UUID;
import java.util.stream.Collectors;

@Service
@CrossOrigin
public class FileService {

    @Value("${file.storage.path:/tmp/file-storage}")
    private String storagePath;
    
    @Value("${file.storage.temp-dir:${user.dir}/tmp}")
    private String tempDir;
    
    @Value("${file.storage.final-dir:${user.dir}/files}")
    private String finalDir;

    // Allowed file extensions
    private static final List<String> ALLOWED_EXTENSIONS = Arrays.asList(".txt", ".jpg", ".jpeg", ".png", ".json");

    private Path getStoragePath() throws IOException {
        Path path = Paths.get(finalDir);
        if (!Files.exists(path)) {
            Files.createDirectories(path);
        }
        return path;
    }
    
    private void ensureUploadDirectories() throws IOException {
        // Validate that the configured paths are valid
        if (tempDir == null || tempDir.trim().isEmpty()) {
            throw new IllegalArgumentException("Temp directory path cannot be null or empty");
        }
        if (finalDir == null || finalDir.trim().isEmpty()) {
            throw new IllegalArgumentException("Final directory path cannot be null or empty");
        }
        
        // Create directories if they don't exist
        Path tempPath = Paths.get(tempDir);
        Path finalPath = Paths.get(finalDir);
        
        if (!Files.exists(tempPath)) {
            Files.createDirectories(tempPath);
        }
        if (!Files.exists(finalPath)) {
            Files.createDirectories(finalPath);
        }
    }

    /**
     * Validates if the file type is allowed
     * @param fileName the name of the file to validate
     * @throws IllegalArgumentException if the file type is not allowed
     */
    private void validateFileType(String fileName) {
        if (fileName == null || fileName.trim().isEmpty()) {
            throw new IllegalArgumentException("File name cannot be null or empty");
        }
        
        String lowerCaseFileName = fileName.toLowerCase();
        boolean isAllowed = ALLOWED_EXTENSIONS.stream()
                .anyMatch(extension -> lowerCaseFileName.endsWith(extension));
        
        if (!isAllowed) {
            throw new IllegalArgumentException(
                "File type not allowed. Only the following file types are permitted: " + 
                String.join(", ", ALLOWED_EXTENSIONS)
            );
        }
    }

    public String startUpload() {
        return UUID.randomUUID().toString();
    }

    private boolean areAllChunksUploaded(String uploadId, int totalChunks, Path storageDir) {
        for (int i = 0; i < totalChunks; i++) {
            Path partPath = storageDir.resolve(String.format("%s_%s.part", uploadId, i));
            if (!Files.exists(partPath)) {
                return false;
            }
        }
        return true;
    }

    public String uploadFile(MultipartFile file, String fileName, int chunkIndex, int totalChunks, String uploadId) throws IOException {
        // Validate file type before processing
        validateFileType(fileName);
        
        // Ensure upload directories exist
        ensureUploadDirectories();
        
        Path tempPath = Paths.get(tempDir);
        Path finalPath = Paths.get(finalDir);

        // Store chunk in tmp with unique name
        String chunkFileName = String.format("%s_%s_%d", uploadId, fileName, chunkIndex);
        Path chunkPath = tempPath.resolve(chunkFileName);
        file.transferTo(chunkPath.toFile());

        // If last chunk, combine all chunks into final file
        if (chunkIndex == totalChunks - 1) {
            Path finalFilePath = finalPath.resolve(fileName);
            try (var outputStream = Files.newOutputStream(finalFilePath)) {
                for (int i = 0; i < totalChunks; i++) {
                    Path currentChunk = tempPath.resolve(String.format("%s_%s_%d", uploadId, fileName, i));
                    Files.copy(currentChunk, outputStream);
                    Files.delete(currentChunk); // Clean up chunk
                }
            }
            return "File uploaded successfully: " + fileName;
        }
        return "Chunk " + chunkIndex + " uploaded";
    }

    public ResponseEntity<Resource> downloadFile(String fileName, String rangeHeader) throws IOException {
        Path filePath = getStoragePath().resolve(fileName);
        File file = filePath.toFile();

        if (!file.exists()) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(null);
        }

        Resource resource = new FileSystemResource(file);
        long fileLength = file.length();

        if (rangeHeader != null && rangeHeader.startsWith("bytes=")) {
            String[] ranges = rangeHeader.replace("bytes=", "").split("-");
            long start = Long.parseLong(ranges[0]);
            long end = ranges.length > 1 && !ranges[1].isEmpty() ? Long.parseLong(ranges[1]) : fileLength - 1;

            if (end >= fileLength || start > end) {
                return ResponseEntity.status(HttpStatus.REQUESTED_RANGE_NOT_SATISFIABLE).body(null);
            }

            long contentLength = end - start + 1;
            HttpHeaders headers = new HttpHeaders();
            headers.add(HttpHeaders.CONTENT_RANGE, "bytes " + start + "-" + end + "/" + fileLength);
            headers.setContentLength(contentLength);
            headers.setContentType(MediaType.APPLICATION_OCTET_STREAM);
            headers.set(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"" + fileName + "\"");

            // Read the requested range
            byte[] data;
            try (RandomAccessFile randomAccessFile = new RandomAccessFile(file, "r")) {
                randomAccessFile.seek(start);
                data = new byte[(int) contentLength];
                randomAccessFile.readFully(data);
            }

            return new ResponseEntity<>(new ByteArrayResource(data), headers, HttpStatus.PARTIAL_CONTENT);
        }

        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_OCTET_STREAM);
        headers.set(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"" + fileName + "\"");
        headers.setContentLength(fileLength);

        return new ResponseEntity<>(resource, headers, HttpStatus.OK);
    }

    public List<String> listFiles() throws IOException {
        Path storageDir = getStoragePath();
        return Files.list(storageDir)
                .filter(Files::isRegularFile)
                .filter(path -> !path.toString().endsWith(".part"))
                .map(path -> path.getFileName().toString())
                .collect(Collectors.toList());
    }

    /**
     * Gets detailed file information for a given filename
     * @param fileName the name of the file to get information for
     * @return FileInfo object containing file path, filename, and file type
     * @throws IOException if file operations fail
     * @throws IllegalArgumentException if file doesn't exist
     */
    public FileInfo getFileInfo(String fileName) throws IOException {
        if (fileName == null || fileName.trim().isEmpty()) {
            throw new IllegalArgumentException("File name cannot be null or empty");
        }
        
        Path filePath = getStoragePath().resolve(fileName);
        File file = filePath.toFile();
        
        if (!file.exists()) {
            throw new IllegalArgumentException("File not found: " + fileName);
        }
        
        String fileType = getFileType(fileName);
        
        return new FileInfo(
            filePath.toAbsolutePath().toString(),
            fileName,
            fileType
        );
    }
    
    /**
     * Extracts the file type from the filename
     * @param fileName the filename to extract type from
     * @return the file type (extension) or "unknown" if no extension found
     */
    private String getFileType(String fileName) {
        int lastDotIndex = fileName.lastIndexOf('.');
        if (lastDotIndex > 0 && lastDotIndex < fileName.length() - 1) {
            return fileName.substring(lastDotIndex + 1).toLowerCase();
        }
        return "unknown";
    }
    
    /**
     * Inner class to hold file information
     */
    public static class FileInfo {
        private final String filePath;
        private final String fileName;
        private final String fileType;
        
        public FileInfo(String filePath, String fileName, String fileType) {
            this.filePath = filePath;
            this.fileName = fileName;
            this.fileType = fileType;
        }
        
        public String getFilePath() {
            return filePath;
        }
        
        public String getFileName() {
            return fileName;
        }
        
        public String getFileType() {
            return fileType;
        }
    }
}
