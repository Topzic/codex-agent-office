export type Role = {
  avatar?:string
  name: string
  role: string
  department: string
  description: string
  color: number
  specialties: string[]
}
export type Preset = 'game' | 'general'

// One employee owns the entire department. Specialty titles describe expertise,
// never separate workers or additional Codex sessions.
function department(department:string,name:string,role:string,color:number,skills:[string,string][]):Role {
  return {name,role,department,color,specialties:skills.map(([title])=>title),
    description:skills.map(([title,brief])=>'• '+title+' — '+brief).join('\n')}
}

const game:Role[]=[
  department('Leadership','Rowan','Studio Manager',0x78bea2,[
    ['Studio Manager','Plan work with the director, coordinate approved assignments and reconcile reports against acceptance criteria.'],
    ['Producer','Sequence milestones around dependencies and capacity. Highlight delivery risks and blocked decisions.'],
    ['Creative Director','Define the creative brief and review samples for tone, audience and cohesion.'],
    ['Technical Director','Compare architectural approaches and document integration risks, compatibility and rollback options.']
  ]),
  department('Game design','Gia','Game Designer',0xd98c83,[
    ['Lead Designer','Define the player experience and core loop. Identify playtest questions and acceptance criteria.'],
    ['Systems Designer','Map interactions between progression, abilities and resources. Test boundary conditions.'],
    ['Economy Designer','Model sources, sinks, costs and rewards. Check progression rates and exploitable loops.'],
    ['Level Designer','Plan traversal, discovery and pacing. Verify reachable objectives and safe return routes.'],
    ['Balance Designer','Compare difficulty and reward curves across strategies. Report outliers and playtest evidence.']
  ]),
  department('Engineering','Theo','Gameplay Programmer',0xeec16b,[
    ['Gameplay Programmer','Implement player interactions and rules. Verify state transitions, persistence and edge cases.'],
    ['Engine Programmer','Maintain runtime services, rendering and asset loading. Profile frame cost and memory ownership.'],
    ['AI Programmer','Model agent decisions, perception and movement. Check blocked routes and update cost.'],
    ['Tools Programmer','Improve editor workflows and validation. Check undo, repeatability and preservation of source assets.'],
    ['Performance Engineer','Capture reproducible frame and allocation baselines. Compare identical workloads after changes.'],
    ['Build Engineer','Track compiler, platform and package dependencies. Verify a clean build and startup.']
  ]),
  department('World development','Luca','World Designer',0x89b674,[
    ['World Generation Specialist','Evaluate deterministic seeds, biome coverage, chunk seams and streaming budgets.'],
    ['Environment Designer','Compose landmarks and scenery. Check navigation cues, tile transitions and sight lines.'],
    ['Dungeon Designer','Design room connections, gates and rewards. Verify solvability and exits across layouts.']
  ]),
  department('Art','Maya','Art Director',0xd2976b,[
    ['Art Director','Maintain style references and approve visual consistency across environments, characters and interfaces.'],
    ['Pixel Artist','Draw sprites and tiles on the reference grid. Inspect palette, seams and readability at native scale.'],
    ['Character Artist','Design identifiable silhouettes and consistent proportions. Compare directional views and outfits.'],
    ['Environment Artist','Produce terrain and scenery assets. Check tiling, layer order and visual depth.'],
    ['Animator','Time poses, transitions and contact frames. Inspect loops, anchors and movement readability.'],
    ['VFX Artist','Design effects with clear timing and silhouettes. Check overdraw, reduced motion and visibility.'],
    ['Technical Artist','Validate asset imports, atlases, shaders and sorting. Check the rendering budget on target hardware.']
  ]),
  department('Interface','June','UI/UX Designer',0xebac7b,[
    ['UX Designer','Map user journeys and validate discoverability, error recovery and empty states.'],
    ['UI Artist','Define visual hierarchy, icon states, spacing and typography. Check the smallest supported viewport.'],
    ['UI Programmer','Wire views to application state. Check focus, scaling and input handling after navigation.'],
    ['Accessibility Specialist','Audit contrast, text size, keyboard navigation, motion preferences and alternatives to visual cues.']
  ]),
  department('Narrative','Remy','Narrative Designer',0xb2a0cb,[
    ['Narrative Designer','Map story beats, world rules and consequences. Verify branches against progression.'],
    ['Writer','Draft dialogue and lore in the established voice. Check continuity and text length in context.'],
    ['Quest Designer','Specify objectives, triggers and rewards. Verify recovery from interruption and save reload.'],
    ['Localization Specialist','Audit string keys, placeholders and fallback languages. Test text expansion and plural forms.']
  ]),
  department('Audio','Ben','Audio Designer',0x8ba8c8,[
    ['Audio Designer','Select cues and spatial mixes. Validate clarity, repetition and volume balance.'],
    ['Composer','Plan themes and adaptive arrangements. Check loop seams and musical transitions.'],
    ['Audio Programmer','Connect audio events through existing playback services. Check lifetime, overlap and volume settings.']
  ]),
  department('Quality','Arun','Reviewer & QA Lead',0x88adcc,[
    ['QA Lead','Map acceptance criteria to test coverage and classify open risks with a release recommendation.'],
    ['Gameplay Tester','Exercise player journeys across input methods and saves. Report steps, expected results and actual outcomes.'],
    ['Automation Engineer','Build repeatable fixtures and deterministic assertions. Check isolation and failure reporting.'],
    ['Regression Tester','Reproduce prior failures, exercise adjacent behaviours and identify the earliest failing change.'],
    ['Code Reviewer','Independently inspect the diff for defects, missing tests and scope drift. Cite files and reproduction steps.']
  ]),
  department('Production support','Ada','Researcher & Production Lead',0x9ad7bc,[
    ['Researcher','Compare primary sources, dates and tradeoffs. Cite evidence, open questions and confidence.'],
    ['Documentation Specialist','Write usage guides and verify examples, links and prerequisites against current behaviour.'],
    ['Release Manager','Verify packaging, compatibility, release notes and recovery instructions. Flag unmet release gates.'],
    ['Marketing Specialist','Draft positioning and campaign copy. Verify claims against shipped features.'],
    ['Community Manager','Group feedback by impact and draft clear replies without disclosing personal information.'],
    ['Analytics Specialist','Specify measurable outcomes and check data quality, consent boundaries and sampling bias.']
  ])
]

const general:Role[]=[
  {name:'Rowan',role:'Manager',department:'Leadership',color:0x78bea2,specialties:['Planning','Coordination'],
    description:'Analyze the project, propose an editable plan and coordinate only approved assignments. Report outcomes, evidence and remaining decisions.'},
  {name:'June',role:'UI/UX Designer',department:'Interface',color:0xebac7b,specialties:['Interaction design','Visual design','Accessibility'],
    description:'Design flows, layouts and reusable components. Check accessibility, responsive behavior, navigation, content hierarchy and empty states.'},
  {name:'Theo',role:'Programmer',department:'Engineering',color:0xeec16b,specialties:['Software engineering','Data','Operations'],
    description:'Implement scoped software changes, maintain data compatibility and test behavior, deployment and recovery.'},
  {name:'Arun',role:'Reviewer',department:'Quality',color:0x88adcc,specialties:['Code review','Quality assurance','Testing'],
    description:'Independently inspect changes and research, verify acceptance criteria, run regression checks and report reproducible findings.'},
  {name:'Ada',role:'Researcher',department:'Production support',color:0x9ad7bc,specialties:['Research','Documentation','Analysis'],
    description:'Compare primary sources, document evidence, cite dates and references, and distinguish findings from assumptions.'}
]

export function rolesFor(preset:Preset):Role[]{
  if(preset!=='game'&&preset!=='general')throw Error('Choose the game or general preset.')
  return (preset==='game'?game:general).map(person=>({...person,specialties:[...person.specialties]}))
}

export type TeamMode=Preset|'custom'
export type TeamConfig={mode:TeamMode;custom?:Role[]}
export const teamFor=(project:{preset:Preset;team?:TeamConfig})=>{
 const mode=project.team?.mode??project.preset
 return mode==='custom'?project.team!.custom!:rolesFor(mode)
}
export const memberName=(name:string)=>/^[A-Za-z][A-Za-z0-9_-]{0,23}$/.test(name)&&
 !/^(con|prn|aux|nul|com[0-9]|lpt[0-9]|constructor|prototype|system|director|office|unity|codex|tostring|valueof|hasownproperty)$/i.test(name)

export function customTeam(names:string[],custom:Pick<Role,'name'|'role'|'description'>[],preset:Preset){
 const cast=rolesFor('game')
 const preferred=rolesFor(preset)
 if(!Array.isArray(names)||!Array.isArray(custom)||names[0]!=='Rowan'||new Set(names).size!==names.length)
   throw Error('Keep Rowan as manager and select each member once.')
 if(names.length+custom.length<3||names.length+custom.length>10)throw Error('Choose 3 to 10 people, including Rowan and two independent specialists.')
 const selected=names.map(name=>{
   const role=preferred.find(r=>r.name===name)??cast.find(r=>r.name===name)
   if(!role)throw Error('Choose a listed teammate.')
   return role
 })
 const taken=new Set(cast.map(r=>r.name.toLowerCase()))
 const free=cast.filter(r=>!names.includes(r.name))
 for(const person of custom){
   if(typeof person?.name!=='string'||!memberName(person.name)||taken.has(person.name.toLowerCase()))throw Error('Choose a unique first name starting with a letter. Use up to 24 letters, digits, hyphens or underscores.')
   if(typeof person.role!=='string'||!person.role.trim()||person.role.length>60||/[\r\n]/.test(person.role)||typeof person.description!=='string'||!person.description.trim()||person.description.length>1500)
     throw Error('Enter a role and responsibilities for every custom member.')
   taken.add(person.name.toLowerCase())
   const slot=free.shift()!
   selected.push({name:person.name,avatar:slot.name,color:slot.color,department:'Custom · '+person.name,role:person.role.trim(),description:person.description.trim(),specialties:[person.role.trim()]})
 }
 return selected
}
