import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import electron from 'vite-plugin-electron/simple';
import { notBundle } from 'vite-plugin-electron/plugin';
import { rmSync } from 'node:fs';

const contentSecurityPolicy = [
    "default-src 'self'",
    "script-src 'self' 'wasm-unsafe-eval'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "media-src 'self' blob:",
    "connect-src 'self'",
    "font-src 'self' data:",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'none'",
    "frame-src 'none'",
    "form-action 'none'",
].join('; ');

const productionCspPlugin = {
    name: 'gesturedesk-production-csp',
    apply: 'build' as const,
    transformIndexHtml(html: string) {
        return html.replace(
            '<head>',
            `<head>\n    <meta http-equiv="Content-Security-Policy" content="${contentSecurityPolicy}">`,
        );
    },
};

export default defineConfig(() => {
    rmSync('dist-electron', { recursive: true, force: true });

    return {
        base: './',
        plugins: [
            react(),
            productionCspPlugin,
            electron({
                main: {
                    entry: 'electron/main.ts',
                    vite: {
                        // Keep native/runtime dependencies (robotjs, get-windows)
                        // external; otherwise node-gyp-build looks for native
                        // binaries relative to the bundled main output.
                        plugins: [notBundle()],
                        build: {
                            outDir: 'dist-electron',
                        },
                    },
                },
                preload: {
                    input: 'electron/preload.ts',
                    vite: {
                        plugins: [notBundle()],
                        build: {
                            outDir: 'dist-electron',
                        },
                    },
                },
                renderer: {},
            }),
        ],
        clearScreen: false,
    };
});
