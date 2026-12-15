declare global {
  interface Window { officeArt?: Record<string,string> }
}
// The standalone design review carries its assets without a local server.
export const asset=(path:string)=>window.officeArt?.[path]??path
