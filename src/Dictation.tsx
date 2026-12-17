import {localSpeech} from './localSpeech'
import {useEffect,useRef,useState,useId,type Dispatch,type SetStateAction} from 'react'
import {LifeBuoy,ArrowUp,Mic,Square,ListChecks,Paperclip,Plus} from 'lucide-react'
import './dictation.css'

type Recognition={
  lang:string
  continuous:boolean
  interimResults:boolean
  start():void
  stop():void
  abort():void
  onresult:(event:{results:ArrayLike<{isFinal:boolean;0:{transcript:string}}>})=>void
  onerror:(event:{error:string})=>void
  onend:()=>void
}
type SpeechWindow=Window&{SpeechRecognition?:new()=>Recognition;webkitSpeechRecognition?:new()=>Recognition}
const messages:Record<string,string>={
  'not-allowed':'Allow microphone access in site settings or use keyboard dictation.',
  'service-not-allowed':'Voice recognition is unavailable here. Try your keyboard microphone.',
  'audio-capture':'No microphone available. Check your input device.',
  'no-speech':'No speech detected. Tap the microphone to try again.',
  network:'Voice recognition could not connect. Try keyboard dictation or type instead.'
}
type Props={
  mic:boolean
  current:boolean
  sending:boolean
  draft:string
  write:Dispatch<SetStateAction<string>>
  submit:()=>void
  help?:()=>void
  label?:string
  message?:{
    compact?:boolean
    shortHint?:string
    placeholder:string
    send:string
    plan?:boolean
    setPlan?:(plan:boolean)=>void
    attach?:(file:File)=>void
    blocked?:boolean
    hideSend?:boolean
  }
  startListening?:boolean
  chat?:boolean
  recording?:(active:boolean)=>void
  direct?:(text:string)=>void
}

export default function Dictation({mic,current,sending,draft,write,submit,chat,recording,direct,message,help,startListening,label}:Props){
  const input=useRef<HTMLInputElement>(null)
  const multiline=useRef<HTMLTextAreaElement>(null)
  const attachment=useRef<HTMLInputElement>(null)
  const active=useRef<Pick<Recognition,'stop'|'abort'>|null>(null)
  const [status,setStatus]=useState('')
  const [listening,listen]=useState(false)
  useEffect(()=>{recording?.(listening);return ()=>recording?.(false)},[listening,recording])
  useEffect(()=>{
    const cancel=()=>{
      const session=active.current
      active.current=null
      session?.abort()
    }
    function hide(){
      if(document.hidden){cancel();listen(false);setStatus('')}
    }
    document.addEventListener('visibilitychange',hide)
    return ()=>{document.removeEventListener('visibilitychange',hide);cancel()}
  },[])
  useEffect(()=>{
    if(!status||listening)return
    const timer=setTimeout(()=>setStatus(''),6000)
    return ()=>clearTimeout(timer)
  },[listening,status])
  const initialMic=useRef(!!(mic&&chat&&startListening))
  useEffect(()=>{
    if(!initialMic.current)return
    // A direct click opens this form. Defer until React's mount replay has finished.
    const timer=setTimeout(()=>{
      initialMic.current=false
      if(!document.hidden&&!sending&&!active.current)toggle()
    },0)
    return ()=>clearTimeout(timer)
  },[])
  function toggle(){
    const win=window as SpeechWindow
    const Speech=win.SpeechRecognition??win.webkitSpeechRecognition
    const local=document.querySelector('meta[name=local-speech]')&&window.AudioWorkletNode&&navigator.mediaDevices?.getUserMedia
    if((!local&&!Speech)||!window.isSecureContext){
      setStatus('Use the microphone on your keyboard or type your request.')
      ;(multiline.current??input.current)?.focus()
      return
    }
    try{
      if(active.current){
        setStatus('Finishing dictation…')
        active.current.stop()
        return
      }
      if(local){
        const session=localSpeech(setStatus,(text,error)=>{
          if(active.current!==session)return
          active.current=null
          listen(false)
          if(text&&direct){setStatus('');direct(text);return}
          if(text)write(prev=>[prev.trimEnd(),text].filter(Boolean).join(' '))
          setStatus(error||(text?'Review before sending.':'Could not understand audio. Try a clearer phrase.'))
        })
        active.current=session
        listen(true)
        setStatus('Opening microphone…')
        return
      }
      const session=new Speech!()
      let partial=''
      let finalCount=0
      const end=(message:string)=>{
        if(session!==active.current)return
        active.current=null
        listen(false)
        setStatus(message)
      }
      session.lang=navigator.language||'en-CA'
      session.continuous=false
      session.interimResults=true
      session.onresult=event=>{
        if(session!==active.current)return
        const results=Array.from(event.results)
        const final=results.filter(r=>r.isFinal)
        const extra=final.slice(finalCount).map(r=>r[0].transcript.trim()).filter(Boolean).join(' ')
        finalCount=Math.max(finalCount,final.length)
        if(extra)write(prev=>prev+(!prev||/\s$/.test(prev)?'':' ')+extra)
        partial=results.filter(r=>!r.isFinal).map(r=>r[0].transcript).join(' ').trim()
        setStatus(partial||'Listening…')
      }
      session.onend=()=>{
        if(active.current===session&&partial)write(prev=>[prev.trimEnd(),partial].filter(Boolean).join(' '))
        end(finalCount||partial?'Dictation added. Review before sending.':messages['no-speech'])
      }
      session.onerror=e=>end(messages[e.error]||'Dictation stopped. Try again or type your request.')
      active.current=session
      listen(true)
      setStatus('Listening… Tap again to stop.')
      session.start()
    }catch{
      const session=active.current
      active.current=null
      listen(false)
      setStatus('Could not start dictation. Try your keyboard microphone.')
      session?.abort()
    }
  }
  const menuId=useId()
  const menu=useRef<HTMLDivElement>(null)
  const [phone,setPhone]=useState(false)
  useEffect(()=>{
    if(!message?.compact)return
    const media=window.matchMedia('(max-width:680px)')
    const resize=()=>setPhone(media.matches)
    resize()
    media.addEventListener('change',resize)
    return ()=>media.removeEventListener('change',resize)
  },[message?.compact])
  const popup=message?.compact&&phone
  const disabled=sending||listening||message?.blocked
  const send=message?.send??(chat?'Ask Rowan':current?'Draft plan':'Add project')
  const name=label??(chat?'Question for Rowan':'Director request')
  return <form className={'dictation'+(message?' chat-compose':'')} onSubmit={e=>{e.preventDefault();if(!disabled&&!active.current)submit()}}>
    {message?<textarea ref={multiline} aria-label={name} rows={1} disabled={sending||listening}
      wrap={popup?'off':undefined} placeholder={popup?message.shortHint??message.placeholder:message.placeholder} value={draft}
      onChange={e=>{write(e.target.value);if(!listening)setStatus('')}}
      onKeyDown={e=>{
        if(!message.hideSend&&e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){
          e.preventDefault()
          e.currentTarget.form?.requestSubmit()
        }
      }}
      onPaste={e=>{
        const file=e.clipboardData.files[0]
        if(file&&message.attach){e.preventDefault();message.attach(file)}
      }}/>:
    <input ref={input} aria-label={name} disabled={chat&&(sending||listening)} placeholder={chat?'Ask Rowan…':current?'Ask your manager anything…':'Add a project to start planning…'} value={draft} onChange={e=>{write(e.target.value);if(!listening)setStatus('')}}/>}
    {popup&&(listening?<button className="dictate" type="button" aria-label="Stop dictation" aria-pressed="true" onClick={toggle}><Square fill="currentColor" size={16}/></button>:
      <button className="chat-more" type="button" aria-label="Chat options" popoverTarget={menuId}><Plus size={21}/></button>)}
    <div className="composer-tools" id={menuId} ref={menu} popover={popup?'auto':undefined}
      onClick={e=>{if(popup&&(e.target as Element).closest('button'))menu.current?.hidePopover()}}>
    {message?.setPlan&&<button className="mode-switch" type="button" aria-label="Plan mode" aria-pressed={message.plan}
      title={message.plan?'Plan mode on. Review a plan before work starts.':'Plan mode off. Instructions can start work immediately.'}
      disabled={listening||sending} onClick={()=>message.setPlan?.(!message.plan)}>
      <ListChecks/><span>Plan</span><span>{message.plan?'On':'Off'}</span>
    </button>}
    {message?.attach&&<>
      <input type="file" hidden ref={attachment} aria-label="Choose attachment" accept="image/png,image/jpeg,image/webp,text/*,.md,.json,.ts,.cs,.tsx,.js,.csv,.log" onChange={e=>{
        const file=e.currentTarget.files?.[0]
        e.currentTarget.value=''
        if(file)message.attach?.(file)
      }}/>
      <button className="dictate" type="button" disabled={sending||listening} title="Attach a screenshot or text file" aria-label="Attach file" onClick={()=>attachment.current?.click()}><Paperclip/>{popup&&'Attach file'}</button>
    </>}
    {help&&current&&<button className="dictate" type="button" title="Ask Rowan for task help" aria-label="Ask Rowan for task help" disabled={listening||sending} onClick={help}><LifeBuoy size={19}/></button>}
    {mic&&current&&!(popup&&listening)&&<button className="dictate" type="button" aria-label={listening?'Stop dictation':'Dictate request'} aria-pressed={listening} disabled={sending} title={listening?'Stop dictation':document.querySelector('meta[name=local-speech]')?'Transcribe on your Pinewater PC after stopping.':'Dictate with your browser. Audio may be processed by its speech service.'} onClick={toggle}>
      {listening?<Square fill="currentColor" size={16}/>:<Mic size={20}/>}{popup&&'Dictate request'}
    </button>}
    </div>
    {!message?.hideSend&&<button disabled={disabled} aria-label={send} title={send}><ArrowUp/></button>}
    {status&&<span className="dictation-note" role="status">{status}</span>}
  </form>
}
