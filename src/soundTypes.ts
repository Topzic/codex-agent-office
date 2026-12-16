export type Recipe={gesture?:string;breath?:number;textureMix?:number;textures?:string[];name:string;source:string;pitch:number;gain:number;cutoff:number;seed:number;notes:number[];spacing:number;decay:number;duration:number;prompt:string;trim?:number;step?:number}
export type Clip={recipe:Recipe;hash:string;decision?:'approved'|'revise'|'skip';file?:string}
export type Batch={id:string;brief:string;at:number;clips:Clip[];folder?:string;feedback?:string;parent?:string;origin?:string}
export type Studio={enabled:boolean;ready:boolean;artist?:string;library:string[];batches:Batch[]}
