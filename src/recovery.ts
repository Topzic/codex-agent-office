export type Recovery={
 check?:{paths:string[];script:string};declined?:boolean;report?:string;requestKey?:string
 code:string;title:string;why:string;next:string;detail:string;files:string[];related:string[];actions:string[];field?:string
}
export function describeError(message:string):Recovery{
 const detail=message.trim()
 const card=(code:string,title:string,why:string,next:string,actions:string[]=['help'],field?:string):Recovery=>
   ({code,title,why,next,detail,actions,files:[],related:[],field})
 const has=(pattern:RegExp)=>pattern.test(detail)
 if(has(/pending or ignored|staged scope|index flags|ignored file|outside this assignment|changed during|since approval|approved edits|previous edit changed|reviewed changes|previous audio assets/i)){
   const result=card('protected','Local changes need review','Pinewater could not verify ownership of every file. The current contents are protected.','Inspect the paths below. Finish any related tasks first. For your own edits, review and save them separately or narrow the plan. Check again when ready.',['check','help'])
   result.files=detail.includes('re-planning: ')?detail.split('re-planning: ')[1].split(/, (?=.{2} )/).map(s=>s.replace(/^[ MADRCU?!]{2} /,'')):[]
   return result
 }
 if(has(/wav|unity audio changed|metadata|destination already|audio approval|audio asset|approved sound|approve sounds|audio handoff|audio file|audio.*changed/i))
   return card('assets','Check the approved audio','The approved files or their Unity destinations could not be verified.','Open Audio production and compare the approved batch with the paths below. Restore the exact originals before retrying. Use a new batch for replacement audio.',['plugins','check','help'])
 if(has(/sign.in|login|authentication|unauthorized|codex.*(connect|install)|credential/i))
   return card('login','Check your Codex connection','Pinewater could not confirm access to Codex.','Open Office setup and choose Check sign-in. Sign in on the office computer if prompted.',['connection','help'])
 if(has(/plugin|audio production|model|whisper|kokoro|python|ffmpeg|audio designer|install.*voice/i))
   return card('plugin','Setup is incomplete','A required tool, model or team member is unavailable.','Check the plugin installation and enable it for this project. For a missing specialist or Codex model, open Team.',['plugins','team','help'])
 if(has(/other project work|another writer|busy|active project|active run|still stopping|wait for.*finish/i))
   return card('busy','Work is already running','A running process must finish before this action can continue.','Wait for it to finish, then check again. No need to submit another plan.',['check','help'])
 if(has(/usage limit|quota|rate limit|429/i))
   return card('limit','Codex usage limit reached','Codex cannot accept another turn right now.','Check your account limit and retry after the reset. A retry uses Codex.',['connection','help'])
 if(has(/timeout|timed out|interrupted|exceeded|no edits|invalid structured|incomplete response/i))
   return card('interrupted','The last attempt stopped','The writer did not return usable changes.','Review the saved work. Restore the previous review if available. Starting another attempt uses Codex.')
 if(has(/reload|record has changed|revision changed|stale|reopen/i))
   return card('stale','This view is out of date','The task or connection has changed.','Refresh the task and review the latest version before deciding.',['refresh','help'])
 if(has(/unity|editor|play mode|edit mode/i))
   return card('unity','Unity needs attention','The Editor check could not finish.','Open the correct project, wait for compilation to finish and check the Unity connection in Manager. A connection check does not run tests.')
 if(has(/specialist|reviewer|writer|approved paths|file names|files to change|plan|preview|scope|replacement|edit path|project path/i)){
   const field=has(/distinct specialists|reviewer|specialist|writer/i)?'agents':has(/file|path/i)?'files':has(/preview/i)?'count':'body'
   return card('plan','Check the plan',detail.slice(0,220),'Correct the highlighted field and save the revised plan before approving.',['edit','help'],field)
 }
 if(has(/fetch|reconnect|network|offline|unavailable/i))
   return card('offline','Office connection interrupted','The browser cannot reach the office computer.','Check the local service and network. Reconnect and inspect the task before repeating an action.',['refresh'])
 return card('unknown','This step needs attention',detail.slice(0,220)||'The office could not complete this action.','Check the latest task state before retrying. Ask Rowan to investigate the details if the cause is unclear.',['help','refresh'])
}
