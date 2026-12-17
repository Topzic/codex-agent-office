import type {Project,Task} from '../src/domain.ts'
export type ArtProfile={brief:string;names:string[];references:string[];files:string[];goal:string;script?:string}
export function artProfile(_p:Project,_t:Task):ArtProfile|undefined{return undefined}
