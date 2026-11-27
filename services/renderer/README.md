# Local renderer

Started by `pnpm dev` or `pnpm dev:web` on 127.0.0.1:8766. POST /renders accepts a validated project snapshot and optional seconds range; GET /renders/:id reports progress; POST /renders/:id/cancel cancels; GET /renders/:id/file downloads the completed MP4. Only one task runs at a time.

Project audio is resolved by UUID and checked against saved metadata. Outputs and the JSON snapshot live in the project exports directory. A temporary MP4 is renamed on completion. HARMONY_PROJECTS_DIR overrides storage for tests. HARMONY_CHROME_PATH overrides the default installed Google Chrome executable.

`pnpm test:video` produces the five acceptance keyframes and a 20-second 1080p60 video using the running isolated services.
