import test from 'node:test'
import assert from 'node:assert/strict'
import {existsSync, mkdirSync, mkdtempDisposableSync, readdirSync, readFileSync, symlinkSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {rolesFor} from '../src/roles.ts'
import {analysisPrompt, discover, generate, instructions, readNotes, updateNotes} from '../server/team.ts'

function project() {
  const temp = mkdtempDisposableSync(join(tmpdir(),'studio-team-'))
  const root = join(temp.path,'Sample Project')
  const directory = join(temp.path,'profile')
  mkdirSync(root)
  return {root,directory,[Symbol.dispose]:()=>temp.remove()}
}

test('the core team has five people and each game department has one owner',()=>{
  const core=rolesFor('general')
  assert.deepEqual(core.map(p=>p.role),['Manager','UI/UX Designer','Programmer','Reviewer','Researcher'])
  assert.equal(new Set(core.map(p=>p.name)).size,5)
  const people = rolesFor('game')
  assert.deepEqual(people.map(p=>p.department),['Leadership','Game design','Engineering','World development','Art','Interface','Narrative','Audio','Quality','Production support'])
  const titles=people.flatMap(p=>p.specialties)
  assert.equal(titles.length,47)
  assert.equal(new Set(titles).size,47)
  for (const key of ['role','name','color'] as const) assert.equal(new Set(people.map(p=>p[key])).size,10)
  assert.equal(people[0].name,'Rowan')
  assert.equal(people.find(p=>p.name==='Theo')?.role,'Gameplay Programmer')
  assert.throws(()=>rolesFor('unknown' as 'game'))
})

test('read-only discovery and game instructions use current engine evidence',()=>{
  using fixture = project()
  const {root,directory} = fixture
  for(const folder of ['.git','ProjectSettings','Packages','Assets/Scripts/Editor/Tests','Docs']) mkdirSync(join(root,folder),{recursive:true})
  writeFileSync(join(root,'.git','HEAD'),'ref: refs/heads/dev\n')
  writeFileSync(join(root,'ProjectSettings','ProjectVersion.txt'),'m_EditorVersion: 6010.2.3f1')
  writeFileSync(join(root,'Packages','manifest.json'),JSON.stringify({dependencies:{'com.unity.inputsystem':'1.0'}}))
  writeFileSync(join(root,'AGENTS.md'),'Private details must stay in the project.')
  writeFileSync(join(root,'Docs','ART.md'),'')
  const before = readdirSync(root,{recursive:true})
  const profile = discover(root)
  for(const term of ['Git — dev','Unity 6010.2.3f1','com.unity.inputsystem','AGENTS.md','Docs/ART.md','Assets/Scripts/Editor/Tests']) assert.ok(profile.includes(term))
  assert.doesNotMatch(profile,/Private details/)
  generate(directory,root,'game',profile)
  assert.deepEqual(readdirSync(root,{recursive:true}),before)
  assert.equal(readdirSync(directory).length,10)
  for(const person of rolesFor('game')) {
    const guide = instructions(directory,person.name)
    assert.match(guide,/Do not use PixelLab AI/)
    assert.ok(guide.includes(person.description))
    for(const title of person.specialties) assert.ok(guide.includes(title))
    assert.ok(guide.includes(profile))
  }
  assert.ok(instructions(directory,'Rowan').includes(analysisPrompt))
  assert.match(instructions(directory,'Maya'),/Start with Docs\/ART.md/)
  assert.match(instructions(directory,'Theo'),/serialized data compatibility/)
})

test('general instructions refresh without losing notes or manual edits',()=>{
  using fixture = project()
  const {root,directory} = fixture
  writeFileSync(join(root,'package.json'), JSON.stringify({scripts:{test:'sensitive command'},dependencies:{react:'19'}}))
  writeFileSync(join(root,'.env'),'sensitive secret')
  const profile = discover(root)
  assert.match(profile,/react/)
  assert.match(profile,/Verification scripts — test/)
  assert.doesNotMatch(profile,/sensitive/)
  generate(directory,root,'general',profile)
  assert.equal(readdirSync(directory).length,5)
  const custom = 'Check two browsers.\n\nUse a keyboard.'
  updateNotes(directory,'Theo',custom)
  const file = join(directory,'Ada','AGENTS.md')
  writeFileSync(file,'A custom guide')
  writeFileSync(join(root,'tsconfig.json'),'{}')
  generate(directory,root,'general',discover(root))
  assert.equal(readNotes(directory,'Theo'),custom)
  assert.match(instructions(directory,'Theo'),/TypeScript/)
  assert.match(instructions(directory,'Theo'),/runtime and package constraints/)
  assert.equal(instructions(directory,'Ada'),'A custom guide')
  assert.match(readFileSync(file+'.proposed','utf8'),/TypeScript/)
  assert.equal(readNotes(directory,'Rowan'),'')
})

test('profile generation rejects traversal and writes inside project folders',()=>{
  using fixture = project()
  const {root,directory} = fixture
  assert.throws(()=>generate(join(root,'bad'),root,'game',''))
  assert.throws(()=>updateNotes(directory,'../Rowan','bad'))
  assert.throws(()=>instructions(directory,'NUL'))
  assert.deepEqual(readdirSync(root),[])
})

test('profile generation rejects junctions before writing any instructions',t=>{
  using fixture = project()
  const {root,directory} = fixture
  mkdirSync(directory)
  try {
    symlinkSync(root,join(directory,'Theo'),'junction')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EPERM') return t.skip('Sandbox forbids creating a junction. Rerun on the host.')
    throw error
  }
  assert.throws(()=>generate(directory,root,'general',''))
  assert.equal(existsSync(join(root,'AGENTS.md')),false)
  assert.deepEqual(readdirSync(directory),['Theo'])
})
