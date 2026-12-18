export type ArtVersion={sourceId?:string;colors?:string[];bounds?:number[];id:string;hash:string;at:number;note:string;width:number;height:number;source:'import'|'codex';basedOn?:string}
export type ArtItem={id:string;name:string;versions:ArtVersion[];decision:'pending'|'approved'|'skip';selected?:string;error?:string;busy?:boolean}
export type ArtBatch={pixel?:number;id:string;revision:number;at:number;task?:string;brief:string;style:string;items:ArtItem[];references:string[];integration?:string;menu?:boolean}
export type ArtStudioState={pixels?:boolean;aseprite?:boolean;pixelRefs?:string[];pixelStyle?:string;enabled:boolean;artist?:string;style:string;ready:boolean;verified:boolean;batches:ArtBatch[];game:boolean}
export type ArtAttachment={batch:string;files:{path:string;hash:string;guid:string;item:string;version:string}[]}
