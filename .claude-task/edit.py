p='src/App.tsx'
s=open(p,encoding='utf-8').read()
def rep(old,new):
    global s
    assert s.count(old)==1,(s.count(old),old[:90])
    s=s.replace(old,new)

# card layout
rep('''<Heart size={17} /></div>
        <div className="student-interest-list">{(shownProfile?.interests ?? []).map((interest) => <Badge key={interest}>{interest}<button type="button" aria-label={`Remove ${interest}`} onClick={() => saveInterest(interest, true)}><X size={12} /></button></Badge>)}</div>
        <InterestQuickAdd onAdd={(interest) => saveInterest(interest)} />
        {!shownProfile?.interests.length && <p className="education-empty">No hobbies or interests have been added yet.</p>}
      </Card>}''','''<span className="student-interest-count" aria-label={`${shownProfile?.interests.length ?? 0} hobbies and interests`}><Heart size={15} />{shownProfile?.interests.length ?? 0}</span></div>
        <InterestQuickAdd existing={shownProfile?.interests ?? []} onAdd={(interest) => saveInterest(interest)} />
        {shownProfile?.interests.length
          ? <div className="student-interest-list">{shownProfile.interests.map((interest) => <span key={interest} className={`student-interest-chip tone-${[...interest].reduce((total, char) => total + char.charCodeAt(0), 0) % 5}`}>{interest}<button type="button" aria-label={`Remove ${interest}`} onClick={() => saveInterest(interest, true)}><X size={12} /></button></span>)}</div>
          : <div className="student-interest-empty"><Heart size={20} /><strong>No hobbies or interests yet</strong><span>Add one above, or pick a suggestion below.</span></div>}
        <InterestSuggestions existing={shownProfile?.interests ?? []} onAdd={(interest) => saveInterest(interest)} />
      </Card>}''')

# quick add form: duplicate guard, primary button when ready
rep('''function InterestQuickAdd({ onAdd }: { onAdd: (interest: string) => void }) {
  const [value, setValue] = useState("");
  return <form className="student-interest-editor" onSubmit={(event) => {
    event.preventDefault();
    const interest = value.trim();
    if (!interest || interest.length > 80) return;
    onAdd(interest);
    setValue("");
  }}>
    <Input aria-label="Add hobby or interest" maxLength={80} placeholder="Add a hobby or interest" value={value} onChange={(event) => setValue(event.target.value)} />
    <Button type="submit" variant="outline" disabled={!value.trim()}><Plus size={14} />Add</Button>
  </form>;
}''','''const INTEREST_SUGGESTIONS = ["Cricket", "Reading", "Music", "Drawing", "Football", "Chess", "Swimming", "Dancing", "Coding", "Traveling", "Gardening", "Cooking"];

function InterestQuickAdd({ existing = [], onAdd }: { existing?: string[]; onAdd: (interest: string) => void }) {
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  return <form className="student-interest-form" onSubmit={(event) => {
    event.preventDefault();
    const interest = value.trim();
    if (!interest || interest.length > 80) return;
    if (existing.some((item) => item.trim().toLocaleLowerCase() === interest.toLocaleLowerCase())) {
      setError(`"${interest}" is already added.`);
      return;
    }
    onAdd(interest);
    setValue("");
    setError("");
  }}>
    <div className="student-interest-editor">
      <Input aria-label="Add hobby or interest" maxLength={80} placeholder="Add a hobby or interest" value={value} onChange={(event) => { setValue(event.target.value); setError(""); }} />
      <Button type="submit" variant={value.trim() ? "primary" : "outline"} disabled={!value.trim()}><Plus size={14} />Add</Button>
    </div>
    {error && <p className="student-interest-error" role="alert">{error}</p>}
  </form>;
}

function InterestSuggestions({ existing, onAdd }: { existing: string[]; onAdd: (interest: string) => void }) {
  const taken = new Set(existing.map((item) => item.trim().toLocaleLowerCase()));
  const suggestions = INTEREST_SUGGESTIONS.filter((item) => !taken.has(item.toLocaleLowerCase())).slice(0, 8);
  if (!suggestions.length) return null;
  return <div className="student-interest-suggestions"><span>Suggestions</span><div>{suggestions.map((item) => <button key={item} type="button" className="student-interest-suggestion" onClick={() => onAdd(item)}><Plus size={12} />{item}</button>)}</div></div>;
}''')
open(p,'w',encoding='utf-8').write(s)

css='''
/* Student hobbies & interests */
.student-interests-card .card-head{align-items:flex-start}
.student-interest-count{display:inline-flex;align-items:center;gap:6px;padding:5px 12px;border-radius:20px;background:#e8f1e9;color:#3f6f47;font:700 12px Manrope,sans-serif}
.student-interest-form{margin:14px 0 0}
.student-interest-form .student-interest-editor{flex-wrap:nowrap}
.student-interest-form .student-interest-editor>input{min-width:0}
.student-interest-form .student-interest-editor>.button{flex:none;min-width:88px;justify-content:center}
.student-interest-error{margin:6px 2px 0;font-size:11px;color:#b3483d}
.student-interests-card .student-interest-list{gap:10px;margin-top:18px}
.student-interest-chip{display:inline-flex;align-items:center;gap:8px;padding:7px 8px 7px 14px;border:1px solid transparent;border-radius:999px;font:600 13px "DM Sans",sans-serif}
.student-interest-chip>button{display:inline-grid;place-items:center;width:20px;height:20px;padding:0;border:0;border-radius:50%;background:rgba(0,0,0,.08);color:inherit;cursor:pointer}
.student-interest-chip>button:hover{background:rgba(0,0,0,.18)}
.student-interest-chip.tone-0{background:#e6f1e7;color:#35643d;border-color:#cfe3d1}
.student-interest-chip.tone-1{background:#e7eefa;color:#37558a;border-color:#d0def4}
.student-interest-chip.tone-2{background:#fdf0dc;color:#855d1f;border-color:#f3dfbc}
.student-interest-chip.tone-3{background:#f6e6f0;color:#80427a;border-color:#ebcfe2}
.student-interest-chip.tone-4{background:#e3f3f2;color:#2d6b69;border-color:#c8e5e3}
.student-interest-empty{display:grid;justify-items:center;gap:4px;margin-top:18px;padding:24px 12px;border:1px dashed #cdd6ca;border-radius:12px;color:#7a847a;text-align:center}
.student-interest-empty strong{font-size:13px;color:#4a534a}
.student-interest-empty span{font-size:11px}
.student-interest-suggestions{margin-top:20px;padding-top:14px;border-top:1px solid #e6eae4}
.student-interest-suggestions>span{display:block;margin-bottom:8px;font:600 11px "DM Sans",sans-serif;letter-spacing:.05em;text-transform:uppercase;color:#8a9288}
.student-interest-suggestions>div{display:flex;flex-wrap:wrap;gap:8px}
.student-interest-suggestion{display:inline-flex;align-items:center;gap:5px;padding:6px 12px;border:1px dashed #b9c7b8;border-radius:999px;background:transparent;color:#4e6a52;font:500 12px "DM Sans",sans-serif;cursor:pointer}
.student-interest-suggestion:hover{background:#eef5ee;border-style:solid}
.app-shell.dark .student-interest-count{background:#2b3d30;color:#a8d1ad}
.app-shell.dark .student-interest-error{color:#f0aaa0}
.app-shell.dark .student-interest-chip.tone-0{background:#25382b;color:#a8d1ad;border-color:#355240}
.app-shell.dark .student-interest-chip.tone-1{background:#232f45;color:#a9c3ee;border-color:#35466a}
.app-shell.dark .student-interest-chip.tone-2{background:#3a3023;color:#e8c98c;border-color:#5a4a30}
.app-shell.dark .student-interest-chip.tone-3{background:#3a2736;color:#e5b3dc;border-color:#5a3b55}
.app-shell.dark .student-interest-chip.tone-4{background:#213a39;color:#9fd9d4;border-color:#325a58}
.app-shell.dark .student-interest-chip>button{background:rgba(255,255,255,.12)}
.app-shell.dark .student-interest-chip>button:hover{background:rgba(255,255,255,.24)}
.app-shell.dark .student-interest-empty{border-color:#3a4a3d;color:#a7b0a7}
.app-shell.dark .student-interest-empty strong{color:#e3e8e2}
.app-shell.dark .student-interest-suggestions{border-top-color:#343d35}
.app-shell.dark .student-interest-suggestions>span{color:#a7b0a7}
.app-shell.dark .student-interest-suggestion{border-color:#4a5f4d;color:#a8d1ad}
.app-shell.dark .student-interest-suggestion:hover{background:#2b3d30}
@media(max-width:520px){.student-interest-form .student-interest-editor{flex-wrap:wrap}.student-interest-form .student-interest-editor>.button{flex:1 1 100%}}
'''
open('src/styles.css','a',encoding='utf-8').write(css)
