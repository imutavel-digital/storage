const express = require('express');
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const crypto = require('crypto');

const app = express();
const port = process.argv[2] || 5001;
const STORAGE_DIR = './storage';
const INDEX_DIR = './indexes';
const AUTH_KEYS_FILE = './.authorized_keys';
const AUTH_LINKS_DIR = './authorized_links';

if (!fs.existsSync(STORAGE_DIR)) fs.mkdirSync(STORAGE_DIR);
if (!fs.existsSync(INDEX_DIR)) fs.mkdirSync(INDEX_DIR);
if (!fs.existsSync(AUTH_LINKS_DIR)) fs.mkdirSync(AUTH_LINKS_DIR);

app.use(express.json());

// Middleware de autenticação
function authenticate(req, res, next) {
  const auth = req.headers['authorization'];
  if (!auth || !auth.startsWith('Bearer ')) return res.sendStatus(403);
  const key = auth.slice(7);
  const keys = fs.readFileSync(AUTH_KEYS_FILE, 'utf-8').split('\n');
  if (!keys.includes(key)) return res.sendStatus(403);
  next();
}

function calcularUsoTotal() {
  const indexFiles = fs.readdirSync(INDEX_DIR);
  let total = 0;

  for (const file of indexFiles) {
    const filePath = path.join(INDEX_DIR, file);
    const content = fs.readFileSync(filePath, 'utf-8').trim();
    const lines = content.split('\n');
    const totalFromFile = parseInt(lines[0], 10);
    if (!isNaN(totalFromFile)) {
      total += totalFromFile;
    }
  }

  return total; // em bytes
}
const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => {
      const { hash } = req.body;
      const tempDir = path.join(STORAGE_DIR, 'temp');
      if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir, { recursive: true });
      cb(null, tempDir);
    },
    filename: (req, file, cb) => {
      const uniqueName = `${Date.now()}-${Math.round(Math.random() * 1E9)}`;
      cb(null, uniqueName);
    }
  }),
  limits: {
    fileSize: 5 * 1024 * 1024 * 1024, // 100MB limit
  },
  fileFilter: (req, file, cb) => {
    // Aceitar qualquer tipo de arquivo
    cb(null, true);
  }
});

function getIndexPath(userHash) {
  return path.join(INDEX_DIR, `${userHash}.txt`);
}

function ensureUserFolder(userHash) {
  const folder = path.join(STORAGE_DIR, userHash);
  if (!fs.existsSync(folder)) fs.mkdirSync(folder, { recursive: true });
  return folder;
}

function updateIndex(userHash, metadata) {
  const indexPath = getIndexPath(userHash);
  let lines = [];
  let totalSize = 0;

  if (fs.existsSync(indexPath)) {
    lines = fs.readFileSync(indexPath, 'utf-8').trim().split('\n');
    totalSize = parseInt(lines.shift() || '0', 10);
  }

  totalSize += metadata.size;
  lines.push(`${metadata.path}|${metadata.mime}|${metadata.size}|${metadata.sha512}`);
  fs.writeFileSync(indexPath, [totalSize, ...lines].join('\n'));
}

function listUserFiles(userHash, searchPath) {
  const indexPath = getIndexPath(userHash);
  if (!fs.existsSync(indexPath)) return [];
  const lines = fs.readFileSync(indexPath, 'utf-8').trim().split('\n');
  lines.shift(); // remove total size
  return lines.filter(line => line.startsWith(searchPath)).map(line => {
    const [path, mime, size, sha512] = line.split('|');
    return { path, mime, size, sha512 };
  });
}

function deleteFileFromIndex(userHash, filePath) {
  const indexPath = getIndexPath(userHash);
  if (!fs.existsSync(indexPath)) return;

  const lines = fs.readFileSync(indexPath, 'utf-8').trim().split('\n');
  let totalSize = parseInt(lines.shift() || '0', 10);
  const updatedLines = lines.filter(line => {
    const [p, , size] = line.split('|');
    if (p === filePath) {
      totalSize -= parseInt(size, 10);
      return false;
    }
    return true;
  });
  fs.writeFileSync(indexPath, [totalSize, ...updatedLines].join('\n'));
}

app.get('/info',(req,res)=>{
  let used = calcularUsoTotal();
  let total = parseInt(process.env.TOTAL_SIZE || 1 * (1024 * 1024 * 1024));
  let free = total - used;
  res.status(200).json({
    name:process.env.NAME || 'Undefined',
    totalSize:total,
    usedSize:used,
    freeSize:free
  })
})

// /upload
app.post('/upload', authenticate, upload.single('file'), (req, res) => {
  try {
    const { sha512, path: filePath, mime, size, hash } = req.body;
    
    // Ler o arquivo do disco temporário
    const tempFilePath = req.file.path;
    const buffer = fs.readFileSync(tempFilePath);
    
    console.log('File uploaded to temp:', tempFilePath);
    console.log('Temp file size:', buffer.length);

    const calculatedSha = crypto.createHash('sha512').update(buffer).digest('hex');
    
    if (calculatedSha !== sha512) {
      // Limpar arquivo temporário
    //   fs.unlinkSync(tempFilePath);
      return res.status(400).json({ error: 'Checksum mismatch' });
    }

    // Mover para localização final
    const userFolder = ensureUserFolder(hash);
    const fullPath = path.join(userFolder, filePath);
    fs.mkdirSync(path.dirname(fullPath), { recursive: true });
    
    fs.renameSync(tempFilePath, fullPath);
    updateIndex(hash, { path: filePath, mime, size: parseInt(size), sha512 });
    
    res.sendStatus(200);
  } catch (error) {
    // Limpar arquivo temporário em caso de erro
    if (req.file?.path && fs.existsSync(req.file.path)) {
      fs.unlinkSync(req.file.path);
    }
    res.status(500).json({ error: 'Upload failed' });
  }
});

// /get
app.post('/get', authenticate, (req, res) => {
  const { hash, path: filePath } = req.body;
  const fileFullPath = path.join(STORAGE_DIR, hash, filePath);
  if (!fs.existsSync(fileFullPath)) return res.sendStatus(404);
  res.sendFile(path.resolve(fileFullPath));
});

// /list
app.post('/list', authenticate, (req, res) => {
  const { hash, search } = req.body;
  const results = listUserFiles(hash, search || '');
  res.json(results);
});

// /delete
app.post('/delete', authenticate, (req, res) => {
  const { hash, path: filePath } = req.body;
  const fileFullPath = path.join(STORAGE_DIR, hash, filePath);
  if (!fs.existsSync(fileFullPath)) return res.sendStatus(404);
  fs.unlinkSync(fileFullPath);
  deleteFileFromIndex(hash, filePath);
  res.sendStatus(200);
});

// /gerar-link
app.post('/gerar-link', authenticate, (req, res) => {
  const { hash, path: filePath } = req.body;
  const linkId = crypto.randomBytes(8).toString('hex');
  const file = path.join(AUTH_LINKS_DIR, `${linkId}.txt`);
  fs.writeFileSync(file, `${hash}/${filePath}`);

  setTimeout(() => {
    if (fs.existsSync(file)) fs.unlinkSync(file);
  }, 2 * 60 * 1000);

  res.json({ link: `/file/${linkId}` });
});

app.get(['/file/:id', '/file/:id/:filename'], (req, res) => {
  let fileName = req.params.filename;
  const file = path.join(AUTH_LINKS_DIR, `${req.params.id}.txt`);
  if (!fs.existsSync(file)) return res.sendStatus(404);

  const [hash, ...pathParts] = fs.readFileSync(file, 'utf-8').trim().split('/');
  const filePath = pathParts.join('/');
  const fileFullPath = path.join(STORAGE_DIR, hash, filePath);
  if (!fs.existsSync(fileFullPath)) return res.sendStatus(404);

  // Recupera o MIME type do indexador
  const indexPath = path.join(INDEX_DIR, `${hash}.txt`);
  if (!fs.existsSync(indexPath)) return res.sendStatus(500);

  const lines = fs.readFileSync(indexPath, 'utf-8').trim().split('\n').slice(1); // ignora a primeira linha (tamanho total)
  const metadataLine = lines.find(line => line.startsWith(filePath + '|'));
  if (!metadataLine) return res.sendStatus(404);

  const [, mime] = metadataLine.split('|');

  // Define o Content-Type correto
  let allow = [
    'text/html',
    'application/xml',
    'text/xml'
  ];
  res.setHeader('Content-Type', mime);
  if(fileName || allow.includes(mime)){
      if(fileName){ fileName = encodeURIComponent(fileName)}
    res.setHeader('Content-Disposition', `attachment; filename="${fileName || id}"`);
  }
  res.sendFile(path.resolve(fileFullPath));
});

// /file/:id
// app.get('/file/:id', (req, res) => {
//   const file = path.join(AUTH_LINKS_DIR, `${req.params.id}.txt`);
//   if (!fs.existsSync(file)) return res.sendStatus(404);

//   const [hash, ...pathParts] = fs.readFileSync(file, 'utf-8').trim().split('/');
//   const filePath = pathParts.join('/');
//   const fileFullPath = path.join(STORAGE_DIR, hash, filePath);
//   if (!fs.existsSync(fileFullPath)) return res.sendStatus(404);

//   res.sendFile(path.resolve(fileFullPath));
// });

app.listen(port, () => console.log(`Storage server running on port ${port}`));

