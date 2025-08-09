import { useState, useEffect } from "react";
import "./index.css";

function App() {
  const [file, setFile] = useState(null);
  const [files, setFiles] = useState([]);
  const [status, setStatus] = useState("");

  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);


  useEffect(() => {
    fetchFiles();
  }, []);

  const fetchFiles = async () => {
    try {
      const response = await fetch("http://localhost:8080/api/files/list");
      if (!response.ok) throw new Error("Failed to fetch files");
      const data = await response.json();
      setFiles(data);
    } catch (error) {
      setStatus(`Error: ${error.message}`);
    }
  };

  const handleFileChange = (event) => {
    const selectedFile = event.target.files[0];
    
    if (selectedFile) {
      const allowedTypes = ['text/plain', 'image/jpeg', 'image/png', 'application/json'];
      const allowedExtensions = ['.txt', '.jpg', '.jpeg', '.png', '.json'];
      
      const fileExtension = '.' + selectedFile.name.split('.').pop().toLowerCase();
      const isAllowedType = allowedTypes.includes(selectedFile.type) || allowedExtensions.includes(fileExtension);
      
      if (isAllowedType) {
        setFile(selectedFile);
        setStatus("");
      } else {
        setStatus("Error: Only .txt, .jpg, .png, and .json files are allowed");
        setFile(null);
        // Reset the input
        event.target.value = '';
      }
    }
  };

  const uploadFile = async () => {
    if (!file) {
      setStatus("Please select a file");
      return;
    }

    const chunkSize = 1024 * 1024; // 1MB
    const totalChunks = Math.ceil(file.size / chunkSize);
    const fileName = file.name;

    try {
      setIsUploading(true);
      setUploadProgress(0);
      setStatus("Starting upload...");
      const uploadIdResponse = await fetch(
        "http://localhost:8080/api/files/start-upload"
      );
      if (!uploadIdResponse.ok) throw new Error("Failed to start upload");
      const uploadId = await uploadIdResponse.text();
      setStatus(`Upload ID: ${uploadId}`);

      for (let chunkIndex = 0; chunkIndex < totalChunks; chunkIndex++) {
        const start = chunkIndex * chunkSize;
        const end = Math.min(start + chunkSize, file.size);
        const chunk = file.slice(start, end);

        const formData = new FormData();
        formData.append("file", chunk, `chunk_${chunkIndex}`);
        formData.append("fileName", fileName);
        formData.append("chunkIndex", chunkIndex);
        formData.append("totalChunks", totalChunks);
        formData.append("uploadId", uploadId);

        setStatus(`Uploading chunk ${chunkIndex + 1} of ${totalChunks}...`);
        setUploadProgress(((chunkIndex + 1) / totalChunks) * 100);
        
        const response = await fetch("http://localhost:8080/api/files/upload", {
          method: "POST",
          body: formData,
        });
        if (!response.ok)
          throw new Error(`Failed to upload chunk ${chunkIndex}`);
        const result = await response.text();
        setStatus(result);
      }

      await fetchFiles();
      setIsUploading(false);
      setUploadProgress(0);
      setFile(null);
    } catch (error) {
      setStatus(`Error: ${error.message}`);
      setIsUploading(false);
      setUploadProgress(0);
    }
  };

  const downloadFile = async (fileName) => {
    try {
      setStatus(`Downloading ${fileName}...`);
      const response = await fetch(
        `http://localhost:8080/api/files/download/${fileName}`
      );
      if (!response.ok) throw new Error(`Failed to download ${fileName}`);

      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      setStatus(`Downloaded ${fileName}`);
    } catch (error) {
      setStatus(`Error: ${error.message}`);
    }
  };

  const getFileIcon = (fileName) => {
    const extension = fileName.split('.').pop()?.toLowerCase();
    switch (extension) {
      case 'pdf':
        return '📄';
      case 'doc':
      case 'docx':
        return '📝';
      case 'jpg':
      case 'jpeg':
      case 'png':
      case 'gif':
        return '🖼️';
      case 'mp4':
      case 'avi':
      case 'mov':
        return '🎥';
      case 'mp3':
      case 'wav':
        return '🎵';
      case 'zip':
      case 'rar':
        return '📦';
      default:
        return '📁';
    }
  };

  const openFileInNewTab = async (fileName) => {
    try {
      setStatus(`Getting file info for ${fileName}...`);
      
      // First call the info endpoint with fileName as request param
      const infoResponse = await fetch(`http://localhost:8080/api/files/info?fileName=${encodeURIComponent(fileName)}`);
      if (!infoResponse.ok) {
        throw new Error(`Failed to get file info for ${fileName}`);
      }
      
      const fileInfo = await infoResponse.json();
      
      if (fileInfo.filePath) {
        // Replace double slashes with single slashes in the filePath
        const cleanFilePath = fileInfo.filePath.replace(/\/\//g, '/');
        
        // Open the cleaned filePath in a new window
        window.open(cleanFilePath, '_blank');
        setStatus("");
      } else {
        throw new Error('No file path found in response');
      }
    } catch (error) {
      setStatus(`Error: ${error.message}`);
    }
  };

  return (
    <div className="h-screen bg-gray-50">
      {/* Main Content */}
      <div className="flex flex-col h-full">
        {/* Header */}
        <header className="bg-white border-b border-gray-200 px-6 py-4">
          <div className="flex items-center justify-between">
            <h2 className="text-2xl font-semibold text-gray-900">Files</h2>
            <button
              className="bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 transition-colors flex items-center"
              onClick={() => document.getElementById('fileInput').click()}
            >
              <span className="mr-2">+</span>
              Upload files
            </button>
          </div>
        </header>

        {/* Content Area */}
        <div className="flex-1 p-6 overflow-auto">
          {/* Upload Section */}
          <div className="mb-8 bg-white rounded-lg border border-gray-200 p-6">
            <h3 className="text-lg font-semibold text-gray-900 mb-4">Upload Files</h3>
            
            <div className="space-y-4">
              <div className="flex items-center space-x-4">
                <input
                  id="fileInput"
                  type="file"
                  accept=".txt,.jpg,.jpeg,.png,.json"
                  className="hidden"
                  onChange={handleFileChange}
                />
                <div className="flex-1">
                  <label htmlFor="fileInput" className="cursor-pointer">
                    <div className="border-2 border-dashed border-gray-300 rounded-lg p-6 text-center hover:border-blue-400 transition-colors">
                      <span className="text-gray-500">
                        {file ? `Selected: ${file.name}` : "Click to select a file or drag and drop"}
                      </span>
                      <p className="text-xs text-gray-400 mt-2">
                        Allowed formats: .txt, .jpg, .png, .json
                      </p>
                    </div>
                  </label>
                </div>
                <button
                  className="bg-blue-600 text-white px-6 py-3 rounded-lg hover:bg-blue-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                  onClick={uploadFile}
                  disabled={!file || isUploading}
                >
                  {isUploading ? 'Uploading...' : 'Upload'}
                </button>
              </div>
              
              {isUploading && (
                <div className="w-full bg-gray-200 rounded-full h-2">
                  <div 
                    className="bg-blue-600 h-2 rounded-full transition-all duration-300"
                    style={{ width: `${uploadProgress}%` }}
                  ></div>
                </div>
              )}


            </div>
          </div>

          {/* Files Grid */}
          <div className="bg-white rounded-lg border border-gray-200 p-6">
            <h3 className="text-lg font-semibold text-gray-900 mb-4">Your Files</h3>
            
            {files.length === 0 ? (
              <div className="text-center py-12">
                <span className="text-6xl mb-4 block">📁</span>
                <p className="text-gray-500 text-lg">No files uploaded yet</p>
                <p className="text-gray-400">Upload your first file to get started</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {files.map((fileName) => (
                    <div key={fileName} className="border border-gray-200 rounded-lg p-4 hover:shadow-md transition-shadow">
                      <div className="flex items-center mb-3">
                        <span className="text-2xl mr-3">{getFileIcon(fileName)}</span>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium text-gray-900 truncate">{fileName}</p>
                        </div>
                      </div>
                      <div className="space-y-2">
                        <button
                          onClick={() => downloadFile(fileName)}
                          className="w-full bg-gray-100 text-gray-700 px-3 py-2 rounded text-sm hover:bg-gray-200 transition-colors"
                        >
                          Download
                        </button>
                        <button
                          onClick={() => openFileInNewTab(fileName)}
                          className="w-full bg-blue-50 text-blue-600 px-3 py-2 rounded text-sm hover:bg-blue-100 transition-colors"
                        >
                          Open
                        </button>
                      </div>
                    </div>
                ))}
              </div>
            )}
          </div>

          

          {/* Status Message */}
          {status && (
            <div className="mt-6 p-4 bg-blue-50 border border-blue-200 rounded-lg">
              <p className="text-blue-800">{status}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default App;
