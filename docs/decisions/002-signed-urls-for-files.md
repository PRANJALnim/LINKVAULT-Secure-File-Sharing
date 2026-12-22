# 002. Private files with signed URLs

**Problem.** The original version stored files with public Cloudinary URLs and returned that URL to the viewer. Anyone who opened a link
once kept a URL that worked forever, past expiry and past the view limit. (The cleanup job also never deleted the
files, because it built the wrong storage ID.)

**Decision.** Files are uploaded as `authenticated` assets, which have no public URL. Each successful open returns a
fresh signed URL valid for 5 minutes. The exact storage ID is saved at upload, and the worker deletes files using it.
Files are kept for 5 minutes after a link is deleted, so the last person given a download URL can still use it.

**Cost.** A viewer who waits more than 5 minutes must open the link again (using another view).

**Rejected.**
- *Streaming every download through the API.* Full control per download, but all file traffic would pass through the
  API servers. Signed URLs let the browser download straight from Cloudinary, so file bytes never pass through the API.

**Revisit when** per-download control is needed (e.g. counting every download separately from views).
