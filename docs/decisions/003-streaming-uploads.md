# 003. Streaming uploads

**Problem.** The original version used multer's memory storage: each file was held fully in RAM before being sent to Cloudinary.
Memory use grows with file size × number of concurrent uploads.

**Evidence.** 10 parallel 50 MB uploads: peak memory 697 MB before, 109 MB with streaming.

**Decision.** Parse the multipart request with busboy and pipe the file part straight into Cloudinary's upload stream.
Nginx also passes uploads through as they arrive (`proxy_request_buffering off`). The frontend sends the file as
the last form field; fields arriving after the file are still validated, and the file is removed if they're invalid.

**Cost.** The file is already in storage before the whole request is validated, so a rejected upload needs a delete.
If that delete also fails, the file is left behind (logged).

**Rejected.**
- *Browser uploads directly to Cloudinary with a signed upload request.* The API would handle no file bytes at all, but
  it needs a "pending" state, a confirmation step and a job to clean up uploads that are never confirmed. More moving
  parts than the problem needs at this size.
- *Multer disk storage.* Fixes memory but writes every file to local disk, which needs cleanup and space in every container.

**Revisit when** upload traffic is large enough that the API's bandwidth matters; then switch to direct uploads.
