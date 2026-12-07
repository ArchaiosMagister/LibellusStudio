#!/bin/bash
set -euo pipefail
mkdir -p .word-lab
npm pack @matbee/libreoffice-converter@2.7.2 --ignore-scripts --pack-destination .word-lab --json > .word-lab/pack.json
node --input-type=module -e 'import {createHash} from "node:crypto";import {readFileSync} from "node:fs";const p=JSON.parse(readFileSync(".word-lab/pack.json"))[0],expected="sha512-62S8uLiFvwbXiCu3IfkO1cDjTyZWUy5nlMsTrmj3l+G5zf5fQcgpvzfRDR9wId+bduarrv11ZDb8Olz5zj4zJA==";if(p.name!=="@matbee/libreoffice-converter"||p.version!=="2.7.2"||p.integrity!==expected||"sha512-"+createHash("sha512").update(readFileSync(".word-lab/"+p.filename)).digest("base64")!==expected)throw Error("Word npm package integrity mismatch");console.log(p.name,p.version,p.integrity)'
tar -xzf ".word-lab/$(node -p "require('./.word-lab/pack.json')[0].filename")" -C .word-lab
