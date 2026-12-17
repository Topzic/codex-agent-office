export type Category='blocked'|'approval'|'playtest'|'paused'|'audio'|'art'|'question'
export type Source={id:string;project:string;title:string;owner:string;status:string;reason:string;updated:number;trashed?:boolean;needsPlaytest?:boolean;dependency?:boolean}
export type AudioItem={revision?:number;task?:string;id:string;project:string;title:string;owner:string;pending:boolean;updated:number}
export type Item={id:string;project:string;title:string;owner:string;reason:string;updated:number;category:Category;action:string}
export type Filter=Category|'all'
export type Props={archived:boolean;onArchiveView:(value:boolean)=>void;items:Item[];projects:{id:string;name:string}[];project:string;filter:Filter;onProject:(id:string)=>void;onFilter:(key:Filter)=>void;onOpen:(item:Item)=>void}
