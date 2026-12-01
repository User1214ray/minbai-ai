"""Single-process entry point for hosted sandboxes.

Binds 0.0.0.0 and reads the PORT environment variable without shell expansion.
"""
import os
import uvicorn

if __name__ == "__main__":
    uvicorn.run("main:app", host="0.0.0.0", port=int(os.getenv("PORT", "8091")),
                access_log=False, proxy_headers=False)
