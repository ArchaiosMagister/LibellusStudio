#!/usr/bin/env bash
# Build the upstream CLI, not an unreviewed prebuilt WASM wrapper.
# Run in the pinned Emscripten SDK container. All sources are build-time only.
set -euo pipefail
version=12.4.3
sha=c65364f01a47bdbbe3347288fcb47974138192b780827ef815fc677429733563
root="$(pwd)"
work="$root/.qpdf-build"
out="$root/.qpdf-wasm"
mkdir -p "$work" "$out"
if [ ! -f "$work/qpdf.tar.gz" ]; then
  curl --fail --location --retry 3 --proto '=https' \
    "https://downloads.sourceforge.net/project/qpdf/qpdf/$version/qpdf-$version.tar.gz" \
    -o "$work/qpdf.tar.gz.part"
  mv "$work/qpdf.tar.gz.part" "$work/qpdf.tar.gz"
fi
printf '%s  %s\n' "$sha" "$work/qpdf.tar.gz" | sha256sum -c -
rm -rf "$work/src" "$work/build"
mkdir -p "$work/src"
tar -xzf "$work/qpdf.tar.gz" -C "$work/src" --strip-components=1
embuilder build zlib libjpeg
cache="$(em-config CACHE)"
sysroot="$cache/sysroot"
libs="$sysroot/lib/wasm32-emscripten"
test -f "$libs/libz.a"
test -f "$libs/libjpeg.a"
test -f "$sysroot/include/zlib.h"
test -f "$sysroot/include/jpeglib.h"
# Keep the secure RNG. Emscripten provides /dev/urandom through Web Crypto.
# Disable implicit host crypto and host dependency discovery.
emcmake cmake -S "$work/src" -B "$work/build" \
  -DCMAKE_BUILD_TYPE=Release \
  -DBUILD_SHARED_LIBS=OFF -DBUILD_STATIC_LIBS=ON \
  -DBUILD_DOC=OFF -DINSTALL_MANUAL=OFF -DINSTALL_EXAMPLES=OFF \
  -DUSE_IMPLICIT_CRYPTO=OFF -DREQUIRE_CRYPTO_NATIVE=ON \
  -DDEFAULT_CRYPTO=native -DUSE_INSECURE_RANDOM=OFF \
  -DSKIP_OS_SECURE_RANDOM=OFF -DRANDOM_DEVICE=/dev/urandom \
  -DPKG_CONFIG_EXECUTABLE=/bin/false \
  -DZLIB_H_PATH="$sysroot/include" -DZLIB_LIB_PATH="$libs/libz.a" \
  -DLIBJPEG_H_PATH="$sysroot/include" -DLIBJPEG_LIB_PATH="$libs/libjpeg.a" \
  -DCMAKE_C_FLAGS="-O2" -DCMAKE_CXX_FLAGS="-O2 -fexceptions" \
  -DCMAKE_EXE_LINKER_FLAGS="-fexceptions -sMODULARIZE=1 -sEXPORT_ES6=1 -sENVIRONMENT=worker,node -sINVOKE_RUN=0 -sEXIT_RUNTIME=0 -sALLOW_MEMORY_GROWTH=1 -sMAXIMUM_MEMORY=536870912 -sEXPORTED_RUNTIME_METHODS=callMain,FS"
cmake --build "$work/build" --target qpdf --parallel 2
test -f "$work/build/qpdf/qpdf.js"
test -f "$work/build/qpdf/qpdf.wasm"
rm -f "$out/"*
cp "$work/build/qpdf/qpdf.js" "$out/qpdf.mjs"
cp "$work/build/qpdf/qpdf.wasm" "$out/qpdf.wasm"
# Preserve upstream license notices. Emscripten's bundled port licenses are
# included as separate files so all binaries have attribution.
find "$work/src" -maxdepth 1 -type f \( -iname 'license*' -o -iname 'notice*' -o -iname 'copyright*' \) -exec cp {} "$out/" \;
if ! find "$out" -maxdepth 1 -iname 'license*' | grep -q .; then echo "Missing QPDF license" >&2; exit 1; fi
for port in zlib libjpeg; do
  if [ "$port" = libjpeg ]; then pattern="*jpeg*"; else pattern="*zlib*"; fi
  dir="$(find "$cache/ports" -maxdepth 2 -type d -iname "$pattern" -print -quit)"
  if [ -z "$dir" ]; then echo "Missing port sources: $port" >&2; exit 1; fi
  # The complete notices from each port are archived, rather than overwritten.
  find "$dir" -maxdepth 4 -type f \( -iname 'license*' -o -iname 'copyright*' -o -name 'README' -o -name 'README.ijg' \) -print0 | tar -czf "$out/NOTICE-$port.tar.gz" --null -T -
done
printf '{"version":"%s","sourceSha256":"%s","sdk":"4.0.10","crypto":"native","maxMemory":536870912}\n' "$version" "$sha" > "$out/provenance.json"
node --input-type=module -e 'import create from "./.qpdf-wasm/qpdf.mjs";const lines=[];const m=await create({noInitialRun:true,print:s=>lines.push(s),printErr:()=>{}});let code;try{code=m.callMain(["--version"]);}catch(e){if(typeof e.status!=="number")throw e;code=e.status;}if(code!==0||!lines.join("\n").includes("12.4.3"))throw Error("QPDF version check failed");console.log(lines.join("\n"));'
