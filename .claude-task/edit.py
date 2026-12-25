p = 'src/App.tsx'
s = open(p, encoding='utf-8').read()
def rep(old, new):
    global s
    assert s.count(old) == 1, (s.count(old), old[:100])
    s = s.replace(old, new)

rep('} from "lucide-react";\n', '} from "lucide-react";\nimport { CheckCheck, Undo2 } from "lucide-react";\n')

rep('      : a.title.localeCompare(b.title));\n  const habitGroups = habitGroupBy === "none"',
'''      : a.title.localeCompare(b.title));
  const markAllCandidates = visibleHabits.filter((habit) => {
    const { checked, canCheck } = habitCheckInState(habit);
    const hasReason = (habit.missedReasons ?? []).some((entry) => entry.date === trackingDate);
    return canCheck && !checked && !isHabitPartialOnTrackingDate(habit) && !hasReason;
  });
  const undoableHabits = visibleHabits.filter((habit) => {
    const { checked, reflectedOnDate } = habitCheckInState(habit);
    return checked && !reflectedOnDate;
  });
  function markAllHabitsDone() {
    markAllCandidates.forEach((habit) => toggleHabitDate(habit));
  }
  function undoAllHabits() {
    if (window.confirm(`Clear the done mark on ${undoableHabits.length} ${undoableHabits.length === 1 ? "habit" : "habits"} for ${dateLabel(trackingDate)}?`)) {
      undoableHabits.forEach((habit) => toggleHabitDate(habit));
    }
  }
  const habitGroups = habitGroupBy === "none"''')

rep('{visibleHabits.length} done</Badge><span>Check a habit when you complete it on that date.</span></div></div>',
    '{visibleHabits.length} done</Badge>{markAllCandidates.length > 0 && <Button type="button" size="sm" onClick={markAllHabitsDone} title="Habits marked partial, or with a reason for not following, are left as you set them."><CheckCheck size={14} />Mark all done ({markAllCandidates.length})</Button>}{undoableHabits.length > 0 && <Button type="button" size="sm" variant="outline" onClick={undoAllHabits}><Undo2 size={14} />Undo all</Button>}<span>Check a habit when you complete it on that date.</span></div></div>')
open(p, 'w', encoding='utf-8').write(s)
