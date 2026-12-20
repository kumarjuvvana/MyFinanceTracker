p='src/App.tsx'
s=open(p,encoding='utf-8').read()
def rep(old,new,count=1):
    global s
    assert s.count(old)==count, (s.count(old), old[:90])
    s=s.replace(old,new)

# Activities tab: scoped class, session counts
rep('<Card className="mindful-habits-card">\n      <div className="card-head"><div><h2 className="section-title">Exercise activities</h2>',
    '<Card className="mindful-habits-card exercise-activities-card">\n      <div className="card-head"><div><h2 className="section-title">Exercise activities</h2>')
rep('<><strong>{activity}</strong><div className="table-actions">',
    '<><span className="exercise-activity-name"><strong>{activity}</strong><small>{(() => { const sessions = logs.filter((log) => log.activity === activity).length; return `${sessions} ${sessions === 1 ? "session" : "sessions"} logged`; })()}</small></span><div className="table-actions">')

# Day cards: total minutes, badges
rep('<p>{dayLogs.length} {dayLogs.length === 1 ? "activity" : "activities"} recorded</p>',
    '<p>{dayLogs.length} {dayLogs.length === 1 ? "activity" : "activities"} recorded{dayLogs.some((log) => log.durationMinutes) ? ` · ${dayLogs.reduce((total, log) => total + (log.durationMinutes ?? 0), 0)} min total` : ""}</p>')
rep('<td data-label="Intensity">{log.intensity}</td>',
    '<td data-label="Intensity"><Badge>{log.intensity}</Badge></td>')
rep('<td data-label="Completion & wellbeing">{log.status === "partial" ? "Partial" : "Completed"}{log.energyLevel ? ` · Energy ${log.energyLevel}/5` : ""}{log.bodyCondition ? ` · ${log.bodyCondition}` : ""}</td>',
    '<td data-label="Completion & wellbeing"><Badge tone={log.status === "partial" ? "amber" : "green"}>{log.status === "partial" ? "Partial" : "Completed"}</Badge>{(log.energyLevel || log.bodyCondition) && <div className="table-secondary">{[log.energyLevel ? `Energy ${log.energyLevel}/5` : "", log.bodyCondition ?? ""].filter(Boolean).join(" · ")}</div>}</td>')

# Target progress: percent + completed state
rep('<div className="exercise-target-progress" key={item.label}>\n            <div><span>{item.label}</span><strong>{item.value} / {item.target} {item.unit}</strong></div>',
    '<div className={`exercise-target-progress${percent >= 100 ? " is-complete" : ""}`} key={item.label}>\n            <div><span>{item.label}</span><strong>{item.value} / {item.target} {item.unit} · {percent}%</strong></div>')
rep('<div className="exercise-target-progress">\n          <div><span>Weekly active days</span><strong>{exerciseAnalytics.thisWeek.activeDays} / {targetsDraft.weeklyActiveDays} days</strong></div>',
    '<div className={`exercise-target-progress${weeklyGoalPercent >= 100 ? " is-complete" : ""}`}>\n          <div><span>Weekly active days</span><strong>{exerciseAnalytics.thisWeek.activeDays} / {targetsDraft.weeklyActiveDays} days · {weeklyGoalPercent}%</strong></div>')
open(p,'w',encoding='utf-8').write(s)

css='''
/* Morning exercise screen */
.exercise-activities-card .inline-form{display:flex;flex-wrap:wrap;align-items:flex-end;gap:10px;margin-bottom:6px}
.exercise-activities-card .inline-form>.field{flex:1 1 260px;min-width:0;margin:0}
.exercise-activities-card .inline-form>.button{flex:none;white-space:nowrap}
.exercise-activities-card .mindful-habit-row{padding:12px 4px;border-radius:8px}
.exercise-activities-card .mindful-habit-row:hover{background:color-mix(in srgb,var(--accent,#4b7953) 6%,transparent)}
.exercise-activity-name{display:grid;gap:2px;min-width:0}
.exercise-activity-name>strong{font-size:12px}
.exercise-activity-name>small{font-size:10px;color:#8b9388}
.app-shell.dark .exercise-activity-name>small{color:#a7b0a7}
.exercise-summary-grid>.card{border-top:3px solid #cfe3d1}
.app-shell.dark .exercise-summary-grid>.card{border-top-color:#3f5a45}
.exercise-target-progress.is-complete>div:first-child strong{color:#2f8f4e}
.exercise-target-progress.is-complete .exercise-target-track>span{background:linear-gradient(90deg,#2f8f4e,#3fb56a)}
.app-shell.dark .exercise-target-progress.is-complete>div:first-child strong{color:#a8d1ad}
.exercise-day-head{flex-wrap:wrap}
.exercise-day-card .data-table td{vertical-align:middle}
.exercise-day-card .table-secondary{margin-top:4px}
.exercise-entry-row{padding:14px;margin-bottom:10px;border:1px solid #e6eae4;border-radius:12px;background:color-mix(in srgb,#f4f6f2 55%,transparent)}
.app-shell.dark .exercise-entry-row{border-color:#343d35;background:#262f28}
@media(max-width:760px){.exercise-entry-row{padding:12px}}
'''
open('src/styles.css','a',encoding='utf-8').write(css)
