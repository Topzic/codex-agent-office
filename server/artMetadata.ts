// Receipt hashes use the original compact importer, including its final LF.
export function spriteMeta(guid:string){
 return ['fileFormatVersion: 2',
   'guid: '+guid,'TextureImporter:',
   '  internalIDToNameTable: []',
   '  externalObjects: {}',
   '  serializedVersion: 13',
   '  mipmaps:',
   '    enableMipMap: 0',
   '  textureSettings:',
   '    serializedVersion: 2',
   '    filterMode: 0',
   '    wrapU: 1',
   '    wrapV: 1',
   '  nPOTScale: 0',
   '  spriteMode: 1',
   '  spritePixelsToUnits: 100',
   '  alphaIsTransparency: 1',
   '  textureType: 8',
   '  maxTextureSize: 8192',
   '  platformSettings:',
   '  - serializedVersion: 4',
   '    buildTarget: DefaultTexturePlatform',
   '    maxTextureSize: 8192',
   '    textureCompression: 0',
   '    overridden: 0',
   ''].join('\n')
}

// Unity expands the compact single-sprite importer on first import. Only accept
// the complete known v13 layout. Unknown fields and platform overrides fail closed.
const platform=(target:string)=>`  - serializedVersion: 4
    buildTarget: ${target}
    maxTextureSize: 8192
    resizeAlgorithm: 0
    textureFormat: -1
    textureCompression: 0
    compressionQuality: 50
    crunchedCompression: 0
    allowsAlphaSplitting: 0
    overridden: 0
    ignorePlatformSupport: 0
    androidETC2FallbackOverride: 0
    forceMaximumCompressionQuality_BC6H_BC7: 0
`
export function importedSpriteMeta(guid:string,targets:string[]){
 return `fileFormatVersion: 2
guid: ${guid}
TextureImporter:
  internalIDToNameTable: []
  externalObjects: {}
  serializedVersion: 13
  mipmaps:
    mipMapMode: 0
    enableMipMap: 0
    sRGBTexture: 1
    linearTexture: 0
    fadeOut: 0
    borderMipMap: 0
    mipMapsPreserveCoverage: 0
    alphaTestReferenceValue: 0.5
    mipMapFadeDistanceStart: 1
    mipMapFadeDistanceEnd: 3
  bumpmap:
    convertToNormalMap: 0
    externalNormalMap: 0
    heightScale: 0.25
    normalMapFilter: 0
    flipGreenChannel: 0
  isReadable: 0
  streamingMipmaps: 0
  streamingMipmapsPriority: 0
  vTOnly: 0
  ignoreMipmapLimit: 0
  grayScaleToAlpha: 0
  generateCubemap: 6
  cubemapConvolution: 0
  seamlessCubemap: 0
  textureFormat: 1
  maxTextureSize: 8192
  textureSettings:
    serializedVersion: 2
    filterMode: 0
    aniso: 1
    mipBias: 0
    wrapU: 1
    wrapV: 1
    wrapW: 0
  nPOTScale: 0
  lightmap: 0
  compressionQuality: 50
  spriteMode: 1
  spriteExtrude: 1
  spriteMeshType: 1
  alignment: 0
  spritePivot: {x: 0.5, y: 0.5}
  spritePixelsToUnits: 100
  spriteBorder: {x: 0, y: 0, z: 0, w: 0}
  spriteGenerateFallbackPhysicsShape: 1
  alphaUsage: 1
  alphaIsTransparency: 1
  spriteTessellationMethod: 0
  spriteTessellationDetail: -1
  spriteGeometrySubdivision: -1
  textureType: 8
  textureShape: 1
  singleChannelComponent: 0
  flipbookRows: 1
  flipbookColumns: 1
  maxTextureSizeSet: 0
  compressionQualitySet: 0
  textureFormatSet: 0
  ignorePngGamma: 0
  applyGammaDecoding: 0
  swizzle: 50462976
  cookieLightType: 0
  platformSettings:
${targets.map(platform).join('')}  spriteSheet:
    serializedVersion: 2
    sprites: []
    outline: []
    customData:
    physicsShape: []
    bones: []
    spriteID: 5e97eb03825dee720800000000000000
    internalID: 0
    vertices: []
    indices:
    edges: []
    weights: []
    secondaryTextures: []
    spriteCustomMetadata:
      entries: []
    nameFileIdTable: {}
  mipmapLimitGroupName:
  pSDRemoveMatte: 0
  userData:
  assetBundleName:
  assetBundleVariant:
`
}

export function matchesImportedSprite(bytes:Buffer,guid:string){
 if(bytes.length>16384)return false
 const text=bytes.toString('utf8').replaceAll('\r\n','\n').replace(/ +$/gm,'')
 const targets=Array.from(text.matchAll(/^    buildTarget: (\w+)$/gm),m=>m[1])
 return targets[0]==='DefaultTexturePlatform'&&new Set(targets).size===targets.length&&
   targets.slice(1).every(name=>['Standalone','Android','iOS','WebGL'].includes(name))&&
   text===importedSpriteMeta(guid,targets)
}
