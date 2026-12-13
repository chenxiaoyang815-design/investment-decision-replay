import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';

const files = {
  '/': ['index.html', 'text/html'],
  '/style.css': ['style.css', 'text/css'],
  '/app.js': ['app.js', 'text/javascript'],
  '/core.js': ['core.js', 'text/javascript']
};
const port = Number(process.env.PORT || 4088);
const server = createServer(async (request, response) => {
  const entry = files[new URL(request.url, 'http://localhost').pathname];
  if (!entry) {
    response.writeHead(404).end();
    return;
  }
  try {
    const bytes = await readFile(new URL('./dist/' + entry[0], import.meta.url));
    response.writeHead(200, { 'Content-Type': entry[1] + '; charset=utf-8' }).end(bytes);
  } catch {
    response.writeHead(500).end();
  }
});
server.on('error', error => {
  console.error(error.message);
  process.exitCode = 1;
});
server.listen(port, '127.0.0.1', () => console.log('http://127.0.0.1:' + port));
