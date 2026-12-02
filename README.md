# f-hub

The homepage lists the games in `src/App.tsx`. Each entry links to its own directory in `public/` with a browser entry point.

Run `npm ci`, then `npm run build` to produce the site. The Deploy workflow publishes `dist/` to the existing f-hub Apache host.

## Beach Volley

In Unity, run the **Tools → Build Beach Volley for f-hub** menu command. Copy the generated loader, framework and WASM into `public/beach-volley/Build/`. Split `WebGL.data.unityweb` into consecutive `unity-data/part-00`, `part-01`, and so on, each below 95 MiB. The site build reassembles them before bundling. Keep the site's player wrapper and room scripts. Unity uses gzip with its browser decompression fallback for the site's current HTTP origin.

The room endpoint needs PHP 7.3+ with a writable system temporary directory. It holds up to four players per room and relays match inputs, snapshots and effects. The creating browser runs the simulation. Rooms use temporary random tokens and expire after disconnect. Room state needs no database, account or manually provisioned secret. Use valid HTTPS before relying on room privacy against anyone who can intercept traffic.

For local online testing, run `php -S 127.0.0.1:8962 -t dist` after building, then create and join a room from two browser profiles.
