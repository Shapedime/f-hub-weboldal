# f-hub

The homepage lists the games in `src/App.tsx`. Each entry links to its own directory in `public/` with a browser entry point.

Run `npm ci`, then `npm run build` to produce the site. The Deploy workflow publishes `dist/` to the existing f-hub Apache host.

## Beach Volley

In Unity, run **Tools → Build Beach Volley for f-hub**. Import the generated output and build the website:

```sh
npm run import:unity -- "C:/path/to/Unity/project/Builds/WebGL"
npm run build
```

Commit the imported files under `unity-data/release/`. The importer reads the generated Unity index and keeps each file in parts of up to 64 MiB. At build time, the site joins the parts, generates a content fingerprint for browser caching, and keeps Unity's startup and background file lists separate.

The progressive build uses gzip. `unity-build.php` serves the files with their compression and MIME headers so the browser can decompress the downloads and compile WebAssembly while it streams. The host must accept `PATH_INFO` for PHP scripts. The website can also build from the original monolithic files in `public/beach-volley/Build/` and `unity-data/part-*` when no release has been imported.

The room endpoint needs PHP 7.3+ with a writable system temporary directory. It holds up to four players per room and relays match inputs, snapshots and effects. The creating browser runs the simulation. Rooms use temporary random tokens and expire after disconnect. Room state needs no database, account or manually provisioned secret. Use valid HTTPS before relying on room privacy against anyone who can intercept traffic.

For local online testing, run `php -S 127.0.0.1:8962 -t dist` after building, then create and join a room from two browser profiles.
