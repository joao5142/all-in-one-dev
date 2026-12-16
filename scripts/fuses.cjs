/* eslint-disable @typescript-eslint/no-require-imports -- script CommonJS do electron-builder */
/**
 * Depois de empacotar: desliga recursos do Electron que um programa malicioso
 * poderia usar para rodar código com a identidade do app (e assim abrir o cofre
 * onde ficam as senhas dos bancos):
 * - rodar o executável como Node (ELECTRON_RUN_AS_NODE);
 * - NODE_OPTIONS e --inspect (injetar código ou um depurador);
 * - carregar o app de fora do .asar.
 * E liga a criptografia dos cookies.
 */
const path = require('node:path')
const { flipFuses, FuseVersion, FuseV1Options } = require('@electron/fuses')

exports.default = async function fuses(context) {
  const { electronPlatformName, appOutDir, packager } = context
  const name = packager.appInfo.productFilename
  const exe =
    electronPlatformName === 'darwin'
      ? path.join(appOutDir, `${name}.app`)
      : electronPlatformName === 'win32'
        ? path.join(appOutDir, `${name}.exe`)
        : path.join(appOutDir, packager.executableName)
  await flipFuses(exe, {
    version: FuseVersion.V1,
    resetAdHocDarwinSignature: electronPlatformName === 'darwin',
    [FuseV1Options.RunAsNode]: false,
    [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
    [FuseV1Options.EnableNodeCliInspectArguments]: false,
    [FuseV1Options.OnlyLoadAppFromAsar]: true,
    [FuseV1Options.EnableCookieEncryption]: true,
  })
}
