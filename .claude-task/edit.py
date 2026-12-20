p='src/App.tsx'
s=open(p,encoding='utf-8').read()
def rep(old,new,count=1):
    global s
    assert s.count(old)==count, (s.count(old), old[:90])
    s=s.replace(old,new)

# title + category badge on one aligned line
rep('<strong>{habit.title} <Badge>{habit.category ?? "Uncategorized"}</Badge></strong>\n        {habit.description && <span>{habit.description}</span>}',
    '<div className="habit-title-line"><strong>{habit.title}</strong><Badge>{habit.category ?? "Uncategorized"}</Badge></div>\n        {habit.description && habit.description.trim().toLocaleLowerCase() !== habit.title.trim().toLocaleLowerCase() && <span className="habit-description">{habit.description}</span>}')

# progress bar with percentage label
rep('<div className="habit-progress-track" role="progressbar" aria-label={`${habit.title} progress`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress.percent}><span style={{ width: `${progress.percent}%` }} /></div>',
    '<div className="habit-progress-line"><div className="habit-progress-track" role="progressbar" aria-label={`${habit.title} progress`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress.percent}><span style={{ width: `${progress.percent}%` }} /></div><strong>{progress.percent}%</strong></div>')

# target-ended note styled as a notice
rep('{targetReached && <small className="habit-tracker-hint">','{targetReached && <small className="habit-tracker-hint is-notice">')

# done pill
rep('<div className="habit-tracker-actions">\n        <label className="habit-day-check">','<div className="habit-tracker-actions">\n        <label className={`habit-day-check${checked ? " is-done" : ""}`}>')

# category chips with habit counts
rep('<div className="mindful-category-chips">{habitCategories.map((category) => <Badge key={category}>{category}</Badge>)}</div>',
    '<div className="mindful-category-chips">{habitCategories.map((category) => <Badge key={category}>{category}<b className="mindful-category-count">{habits.filter((habit) => (habit.category ?? "Uncategorized") === category).length}</b></Badge>)}</div>')

# date toolbar: done summary
rep('<span>Check a habit when you complete it on that date.</span></div>',
    '<div className="habit-date-summary"><Badge tone="green">{visibleHabits.filter((habit) => habitCheckInState(habit, habitProgress(habit)).checked).length} of {visibleHabits.length} done</Badge><span>Check a habit when you complete it on that date.</span></div></div>')
open(p,'w',encoding='utf-8').write(s)

css='''
/* Habits screen */
.mindful-category-manager .inline-form{display:flex;flex-wrap:wrap;align-items:flex-end;gap:10px}
.mindful-category-manager .inline-form>.field{flex:1 1 260px;min-width:0;margin:0}
.mindful-category-manager .inline-form>.button{flex:none;white-space:nowrap}
.mindful-category-chips .badge{align-items:center;gap:6px}
.mindful-category-count{display:inline-grid;place-items:center;min-width:16px;height:16px;padding:0 4px;border-radius:10px;background:#e1ece2;color:#4b7953;font:700 9px "DM Sans",sans-serif}
.habit-date-summary{display:flex;align-items:center;gap:10px;flex-wrap:wrap;justify-content:flex-end}
.habit-date-summary>span{font-size:10px;color:#858d83}
.habit-tracker-row{padding:14px 0;gap:18px}
.habit-title-line{display:flex;align-items:center;flex-wrap:wrap;gap:6px 10px;min-width:0}
.habit-title-line>strong{font-size:13px;color:#414a42;overflow-wrap:anywhere}
.habit-description{font-size:11px;color:#858d83;white-space:pre-wrap}
.habit-progress-meta{gap:3px 0}
.habit-progress-meta>span+span::before{content:"\\00b7";margin:0 8px;opacity:.6}
.habit-progress-line{display:flex;align-items:center;gap:10px}
.habit-progress-line>.habit-progress-track{flex:1;min-width:0}
.habit-progress-line>strong{flex:none;min-width:34px;text-align:right;font:700 11px Manrope,sans-serif;color:#4b7953}
.habit-tracker-hint.is-notice{padding:7px 10px;border-radius:8px;background:#fff4e5;color:#8a6a35}
.habit-day-check{padding:4px 10px;border:1px solid #e1e6df;border-radius:20px}
.habit-day-check.is-done{background:#eaf4eb;border-color:#cfe3d1;color:#3f6f47;font-weight:600}
.app-shell.dark .mindful-category-count{background:#2f4434;color:#a8d1ad}
.app-shell.dark .habit-date-summary>span,.app-shell.dark .habit-description{color:#a7b0a7}
.app-shell.dark .habit-title-line>strong{color:#e3e8e2}
.app-shell.dark .habit-progress-line>strong{color:#a8d1ad}
.app-shell.dark .habit-tracker-hint.is-notice{background:#3a3326;color:#e6c98f}
.app-shell.dark .habit-day-check{border-color:#3a4a3d}
.app-shell.dark .habit-day-check.is-done{background:#2b3d30;border-color:#3f5a45;color:#a8d1ad}
@media(max-width:760px){.habit-date-summary{justify-content:flex-start}.habit-tracker-row{gap:10px}}
'''
open('src/styles.css','a',encoding='utf-8').write(css)
