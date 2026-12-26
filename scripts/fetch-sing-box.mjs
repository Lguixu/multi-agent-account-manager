import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync, copyFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join, resolve } from "node:path";
import { readdirSync } from "node:fs";

const SING_BOX_VERSION = "1.12.24";
const TARGET_ASSETS = {
  "aarch64-apple-darwin": {
    archive: `sing-box-${SING_BOX_VERSION}-darwin-arm64.tar.gz`,
    binName: "sing-box",
    outName: "sing-box-aarch64-apple-darwin",
    isZip: false,
  },
  "x86_64-apple-darwin": {
    archive: `sing-box-${SING_BOX_VERSION}-darwin-amd64.tar.gz`,
    binName: "sing-box",
    outName: "sing-box-x86_64-apple-darwin",
    isZip: false,
  },
  "x86_64-pc-windows-msvc": {
    archive: `sing-box-${SING_BOX_VERSION}-windows-amd64.zip`,
    binName: "sing-box.exe",
    outName: "sing-box-x86_64-pc-windows-msvc.exe",
    isZip: true,
  },
};

function defaultHostTargets() {
  if (process.platform === "darwin") {
    return process.arch === "arm64" ? ["aarch64-apple-darwin"] : ["x86_64-apple-darwin"];
  }
  if (process.platform === "win32") {
    return ["x86_64-pc-windows-msvc"];
  }
  return [];
}

function parseTargetsArg(argv) {
  const idx = argv.indexOf("--targets");
  if (idx >= 0 && argv[idx + 1]) {
    return argv[idx + 1]
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return defaultHostTargets();
}

async function fetchBinaryForTarget(target, binDir) {
  const spec = TARGET_ASSETS[target];
  if (!spec) {
    throw new Error(`Unsupported sing-box target triple: ${target}`);
  }
  const destPath = join(binDir, spec.outName);
  const stampPath = join(binDir, `.sing-box-version-${target}`);
  const stampedVersion = existsSync(stampPath) ? readFileSync(stampPath, "utf8").trim() : "";
  if (
    existsSync(destPath) &&
    statSync(destPath).size > 1024 * 1024 &&
    stampedVersion === SING_BOX_VERSION
  ) {
    console.log(`[sing-box] already present (v${SING_BOX_VERSION}): ${destPath}`);
    return;
  }

  const url = `https://github.com/SagerNet/sing-box/releases/download/v${SING_BOX_VERSION}/${spec.archive}`;
  console.log(`[sing-box] downloading ${url}`);
  const resp = await fetch(url, { redirect: "follow" });
  if (!resp.ok) {
    throw new Error(`Failed to download ${url}: HTTP ${resp.status}`);
  }
  const bytes = Buffer.from(await resp.arrayBuffer());
  const tmpDir = join(binDir, `.tmp-${target}`);
  rmSync(tmpDir, { recursive: true, force: true });
  mkdirSync(tmpDir, { recursive: true });

  const archivePath = join(tmpDir, spec.archive);
  writeFileSync(archivePath, bytes);

  try {
    if (spec.isZip) {
      if (process.platform === "win32") {
        try {
          execFileSync("tar", ["-xf", archivePath, "-C", tmpDir], { stdio: "inherit" });
        } catch {
          execFileSync(
            "powershell",
            [
              "-NoProfile",
              "-Command",
              `Add-Type -AssemblyName System.IO.Compression.FileSystem; [System.IO.Compression.ZipFile]::ExtractToDirectory('${archivePath.replaceAll("'", "''")}', '${tmpDir.replaceAll("'", "''")}')`,
            ],
            { stdio: "inherit" }
          );
        }
      } else {
        execFileSync("unzip", ["-oq", archivePath, "-d", tmpDir], { stdio: "inherit" });
      }
    } else {
      execFileSync("tar", ["-xzf", archivePath, "-C", tmpDir], { stdio: "inherit" });
    }
    const innerFolder = spec.archive.replace(/(\.tar\.gz|\.zip)$/, "");
    const extracted = join(tmpDir, innerFolder, spec.binName);
    if (!existsSync(extracted)) {
      throw new Error(`Expected binary not found in archive: ${extracted}`);
    }
    const stagingPath = `${destPath}.tmp-${process.pid}`;
    copyFileSync(extracted, stagingPath);
    if (!spec.isZip) {
      chmodSync(stagingPath, 0o755);
    }
    renameSync(stagingPath, destPath);
    writeFileSync(stampPath, `${SING_BOX_VERSION}\n`, "utf8");
    console.log(`[sing-box] ready (v${SING_BOX_VERSION}): ${destPath}`);
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
}


const MIHOMO_VERSION = "1.19.36";

function findFileRecursive(dir, predicate) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      const found = findFileRecursive(full, predicate);
      if (found) return found;
    } else if (predicate(entry.name)) {
      return full;
    }
  }
  return null;
}

async function fetchMihomoForWindows(binDir) {
  const destPath = join(binDir, "mihomo-x86_64-pc-windows-msvc.exe");
  const stampPath = join(binDir, ".mihomo-version");
  const stamped = existsSync(stampPath) ? readFileSync(stampPath, "utf8").trim() : "";
  if (existsSync(destPath) && statSync(destPath).size > 10 * 1024 * 1024 && stamped === MIHOMO_VERSION) {
    console.log(`[mihomo] already present (v${MIHOMO_VERSION}): ${destPath}`);
    return;
  }
  const archive = `mihomo-windows-amd64-compatible-v${MIHOMO_VERSION}.zip`;
  const url = `https://github.com/MetaCubeX/mihomo/releases/download/v${MIHOMO_VERSION}/${archive}`;
  console.log(`[mihomo] downloading ${url}`);
  const resp = await fetch(url, { redirect: "follow" });
  if (!resp.ok) {
    throw new Error(`Failed to download ${url}: HTTP ${resp.status}`);
  }
  const bytes = Buffer.from(await resp.arrayBuffer());
  const tmpDir = join(binDir, ".tmp-mihomo");
  rmSync(tmpDir, { recursive: true, force: true });
  mkdirSync(tmpDir, { recursive: true });
  const archivePath = join(tmpDir, archive);
  writeFileSync(archivePath, bytes);
  try {
    try {
      execFileSync("tar", ["-xf", archivePath, "-C", tmpDir], { stdio: "inherit" });
    } catch {
      execFileSync(
        "powershell",
        [
          "-NoProfile",
          "-Command",
          `Add-Type -AssemblyName System.IO.Compression.FileSystem; [System.IO.Compression.ZipFile]::ExtractToDirectory('${archivePath.replaceAll("'", "''")}', '${tmpDir.replaceAll("'", "''")}')`,
        ],
        { stdio: "inherit" }
      );
    }
    const extracted = findFileRecursive(tmpDir, (n) => n.toLowerCase().startsWith("mihomo") && n.toLowerCase().endsWith(".exe"));
    if (!extracted || !existsSync(extracted)) {
      throw new Error("mihomo executable not found in archive");
    }
    copyFileSync(extracted, destPath);
    writeFileSync(stampPath, `${MIHOMO_VERSION}\n`, "utf8");
    console.log(`[mihomo] ready (v${MIHOMO_VERSION}): ${destPath}`);
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
}

async function main() {
  const targets = parseTargetsArg(process.argv.slice(2));
  if (targets.length === 0) {
    console.log("[sing-box] no targets to fetch on this platform");
    return;
  }
  const binDir = resolve(process.cwd(), "src-tauri", "binaries");
  mkdirSync(binDir, { recursive: true });
  for (const target of targets) {
    await fetchBinaryForTarget(target, binDir);
  }
  if (targets.includes("x86_64-pc-windows-msvc")) {
    await fetchMihomoForWindows(binDir);
  }
  if (process.platform === "darwin") {
    const arm64Bin = join(binDir, "sing-box-aarch64-apple-darwin");
    const x64Bin = join(binDir, "sing-box-x86_64-apple-darwin");
    const arm64Stamp = join(binDir, ".sing-box-version-aarch64-apple-darwin");
    const x64Stamp = join(binDir, ".sing-box-version-x86_64-apple-darwin");
    const universalBin = join(binDir, "sing-box-universal-apple-darwin");
    const arm64Ready =
      existsSync(arm64Bin) &&
      existsSync(arm64Stamp) &&
      readFileSync(arm64Stamp, "utf8").trim() === SING_BOX_VERSION;
    const x64Ready =
      existsSync(x64Bin) &&
      existsSync(x64Stamp) &&
      readFileSync(x64Stamp, "utf8").trim() === SING_BOX_VERSION;
    if (arm64Ready && x64Ready) {
      const universalTmp = `${universalBin}.tmp-${process.pid}`;
      execFileSync("lipo", ["-create", "-output", universalTmp, arm64Bin, x64Bin], {
        stdio: "inherit",
      });
      chmodSync(universalTmp, 0o755);
      renameSync(universalTmp, universalBin);
      console.log(`[sing-box] ready (v${SING_BOX_VERSION}): ${universalBin}`);
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
