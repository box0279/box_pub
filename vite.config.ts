import { createReadStream } from 'node:fs';
import { cp, mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

const root = __dirname;
const imageRoot = join(root, 'image');
const imageTypes: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif'
};

function shanghaiDate(mtimeMs: number): string {
  const shifted = new Date(mtimeMs + 8 * 60 * 60 * 1000);
  const year = shifted.getUTCFullYear();
  const month = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const day = String(shifted.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

async function essayNames(): Promise<string[]> {
  const names = await readdir(root);
  return names.filter(name => name.endsWith('.md') && !name.includes('/') && !name.includes('\\'));
}

async function essayCatalog() {
  const names = await essayNames();
  const files = await Promise.all(names.map(async name => {
    const info = await stat(join(root, name));
    return { name, modified: shanghaiDate(info.mtimeMs) };
  }));
  return files.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'));
}

function essays(): Plugin {
  return {
    name: 'box-essays',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const path = decodeURIComponent(req.url?.split('?')[0] ?? '');
        if (path === '/writings.json') {
          const body = JSON.stringify(await essayCatalog());
          res.setHeader('content-type', 'application/json; charset=utf-8');
          res.end(body);
          return;
        }
        if (path.startsWith('/image/')) {
          const file = normalize(join(root, path.replace(/^\/+/, '')));
          if (!file.startsWith(imageRoot)) return next();
          try {
            await stat(file);
          } catch {
            return next();
          }
          res.setHeader('content-type', imageTypes[extname(file).toLowerCase()] ?? 'application/octet-stream');
          createReadStream(file).pipe(res);
          return;
        }
        if (path.endsWith('.md') && !path.slice(1).includes('/')) {
          const file = join(root, path.slice(1));
          try {
            const text = await readFile(file);
            res.setHeader('content-type', 'text/markdown; charset=utf-8');
            res.end(text);
          } catch {
            next();
          }
          return;
        }
        next();
      });
    },
    async closeBundle() {
      const out = join(root, 'dist');
      const catalog = await essayCatalog();
      await mkdir(out, { recursive: true });
      await writeFile(join(out, 'writings.json'), JSON.stringify(catalog));
      await Promise.all(catalog.map(file => cp(join(root, file.name), join(out, file.name))));
      await cp(imageRoot, join(out, 'image'), { recursive: true }).catch(() => undefined);
    }
  };
}

export default defineConfig({
  root,
  publicDir: false,
  server: { host: '127.0.0.1', port: 5186, strictPort: true },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        box: join(root, 'index.html'),
        read: join(root, 'read.html')
      }
    }
  },
  plugins: [essays()]
});
