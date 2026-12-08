import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');

const sourceDir = path.join(projectRoot, 'node_modules', '@vladmandic', 'human', 'models');
const targetDir = path.join(projectRoot, 'public', 'models', 'human');

const REQUIRED_MODELS = ['blazeface.json', 'facemesh.json', 'faceres.json'];
const OPTIONAL_MODELS = ['antispoof.json', 'liveness.json'];

function copyModels() {
  if (!fs.existsSync(sourceDir)) {
    console.warn(`[copy-human-models] Diretório não encontrado: ${sourceDir}`);
    return;
  }

  fs.mkdirSync(targetDir, { recursive: true });

  const manifests = [...REQUIRED_MODELS, ...OPTIONAL_MODELS];
  const copied = [];

  for (const manifestName of manifests) {
    const manifestSrc = path.join(sourceDir, manifestName);
    if (!fs.existsSync(manifestSrc)) {
      if (REQUIRED_MODELS.includes(manifestName)) {
        throw new Error(`[copy-human-models] Modelo obrigatório ausente: ${manifestSrc}`);
      }
      continue;
    }

    const manifestDest = path.join(targetDir, manifestName);
    fs.copyFileSync(manifestSrc, manifestDest);
    copied.push(manifestName);

    const parsed = JSON.parse(fs.readFileSync(manifestSrc, 'utf8'));
    const weightGroups = Array.isArray(parsed.weightsManifest) ? parsed.weightsManifest : [];

    for (const group of weightGroups) {
      const paths = Array.isArray(group.paths) ? group.paths : [];
      for (const relPath of paths) {
        const weightSrc = path.join(sourceDir, relPath);
        const weightDest = path.join(targetDir, relPath);
        if (!fs.existsSync(weightSrc)) {
          throw new Error(`[copy-human-models] Arquivo de pesos ausente: ${weightSrc}`);
        }
        fs.mkdirSync(path.dirname(weightDest), { recursive: true });
        fs.copyFileSync(weightSrc, weightDest);
        copied.push(relPath);
      }
    }
  }

  console.log(`[copy-human-models] ${copied.length} arquivo(s) copiado(s) para public/models/human/`);
}

copyModels();
