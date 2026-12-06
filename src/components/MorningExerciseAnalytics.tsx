import type { ExerciseDaySummary, ExerciseTrendPoint } from "../lib/morningExerciseAnalytics";

type ExerciseMetric = "minutes" | "walkingMinutes" | "activeDays" | "pushUpReps" | "deepKneeBendReps";

export function ExerciseBarChart({ title, description, points, series }: {
  title: string;
  description: string;
  points: ExerciseTrendPoint[];
  series: Array<{ label: string; metric: ExerciseMetric; color: "green" | "teal" | "blue" }>;
}) {
  const maximum = Math.max(1, ...points.flatMap((point) => series.map((item) => point[item.metric])));
  return <section className="exercise-analytics-card card">
    <div className="exercise-analytics-heading"><div><h3>{title}</h3><p>{description}</p></div></div>
    <div className="exercise-chart-plot" style={{ gridTemplateColumns: `repeat(${points.length}, minmax(0, 1fr))` }} role="img" aria-label={`${title}: ${points.map((point) =>
      `${point.label}: ${series.map((item) => `${item.label} ${point[item.metric]}`).join(", ")}`).join("; ")}`}>
      {points.map((point) => <div className="exercise-chart-column" key={point.key}>
        <div className="exercise-chart-bars">
          {series.map((item) => {
            const value = point[item.metric];
            return <div
              key={item.metric}
              className={`exercise-chart-bar exercise-chart-bar-${item.color}`}
              style={{ height: `${value ? Math.max(4, value / maximum * 100) : 0}%` }}
              title={`${item.label}: ${value}`}
            />;
          })}
        </div>
        <small>{point.label}</small>
      </div>)}
    </div>
    {series.length > 1 && <div className="exercise-chart-legend">{series.map((item) =>
      <span key={item.metric}><i className={`exercise-chart-legend-dot exercise-chart-bar-${item.color}`} />{item.label}</span>)}</div>}
  </section>;
}

export function ExerciseConsistencyCalendar({ monthLabel, days }: {
  monthLabel: string;
  days: ExerciseDaySummary[];
}) {
  return <section className="exercise-analytics-card card">
    <div className="exercise-analytics-heading"><div><h3>Monthly consistency</h3><p>{monthLabel} · shaded days show recorded activity</p></div></div>
    <div className="exercise-calendar-grid" role="group" aria-label={`${monthLabel} exercise consistency`}>
      {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((day) =>
        <span className="exercise-calendar-weekday" key={day}>{day}</span>)}
      {days.map((day) => <span
        role="img"
        aria-label={`${day.date}${day.isCurrentMonth ? "" : ", outside this month"}: ${day.sessions} sessions, ${day.minutes} minutes`}
        className={`exercise-calendar-day${day.isCurrentMonth ? "" : " outside-month"}${day.isToday ? " today" : ""}${day.activeDays ? ` activity-level-${day.minutes >= 60 ? 3 : day.minutes >= 30 ? 2 : 1}` : ""}`}
        key={day.date}
        title={`${day.date}: ${day.sessions} sessions · ${day.minutes} min`}
      >{Number(day.date.slice(-2))}</span>)}
    </div>
    <p className="exercise-calendar-legend">Activity is based only on saved records; intensity shading reflects recorded duration.</p>
  </section>;
}
