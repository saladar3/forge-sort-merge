import { defineConfig, loadEnv, type Plugin } from 'vite';

function platformSdkHtmlPlugin(
  projectId: string,
  publicToken: string,
  usePikabuSdk: boolean
): Plugin {
  return {
    name: 'platform-sdk-inject',
    transformIndexHtml(html) {
      let injection = '';
      if (projectId && publicToken) {
        const safeId = encodeURIComponent(projectId.trim());
        const safeToken = encodeURIComponent(publicToken.trim());
        injection += `
    <script>
      window.__GP_READY_PROMISE__ = new Promise(function (resolve) {
        window.onGPInit = function (gp) {
          window.gp = gp;
          resolve(gp);
        };
      });
    </script>
    <script async src="https://gs.eponesh.com/sdk/gamepush.js?projectId=${safeId}&publicToken=${safeToken}&callback=onGPInit"></script>`;
      }
      if (usePikabuSdk) {
        injection += `
    <script async src="https://games.pikabu.ru/sdk/sdk.js"></script>`;
      }
      if (!injection) return html;
      return html.replace('</head>', `${injection}\n  </head>`);
    }
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const projectId = env.VITE_GP_PROJECT_ID || process.env.VITE_GP_PROJECT_ID || '';
  const publicToken = env.VITE_GP_PUBLIC_TOKEN || process.env.VITE_GP_PUBLIC_TOKEN || '';
  const usePikabuSdk =
    (env.VITE_PIKABU_SDK || process.env.VITE_PIKABU_SDK || '').toLowerCase() === 'true';

  return {
    base: './',
    plugins: [platformSdkHtmlPlugin(projectId, publicToken, usePikabuSdk)],
    build: {
      sourcemap: false,
      target: 'es2020',
      assetsInlineLimit: 4096,
      chunkSizeWarningLimit: 2500
    }
  };
});
