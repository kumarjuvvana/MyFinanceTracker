p = 'src/App.tsx'
s = open(p, encoding='utf-8').read()
def rep(old, new):
    global s
    assert s.count(old) == 1, (s.count(old), old[:100])
    s = s.replace(old, new)

# state
rep('  const savedReflectionView = useSavedScreenView("mind-reflections");\n  const [activeTab, setActiveTab] = useState<"habits" | "reflections" | "calendar" | "insights">("habits");',
    '  const savedReflectionView = useSavedScreenView("mind-reflections");\n  const savedCategoryView = useSavedScreenView("mind-habit-categories");\n  const [activeTab, setActiveTab] = useState<"habits" | "categories" | "reflections" | "calendar" | "insights">("habits");')
rep('  const [categoryError, setCategoryError] = useState("");\n',
    '''  const [categoryError, setCategoryError] = useState("");
  const [categoryView, setCategoryView] = useState<RecordViewMode>(() => savedViewMode(savedCategoryView));
  const [categorySearch, setCategorySearch] = useState(() => savedCategoryView.search ?? "");
  const [categorySort, setCategorySort] = useState(() => savedScreenSetting(savedCategoryView, "sortBy", "name", ["name", "most-used", "type"]));
  const [categoryPage, setCategoryPage] = useState(0);
  const [categoryPageSize, setCategoryPageSize] = useState(() => savedPageSize(savedCategoryView));
''')

# derived rows
rep('    ...habits.map((habit) => habit.category ?? "").filter(Boolean),\n  ])];\n',
'''    ...habits.map((habit) => habit.category ?? "").filter(Boolean),
  ])];
  const categoryRows = habitCategories.map((name) => {
    const members = habits.filter((habit) => (habit.category ?? "Uncategorized") === name);
    return {
      name,
      builtIn: name === "Uncategorized" || (DEFAULT_MINDFUL_HABIT_CATEGORIES as readonly string[]).includes(name),
      used: members.length,
      titles: members.map((habit) => habit.title),
    };
  });
  const categoryQuery = categorySearch.trim().toLocaleLowerCase();
  const visibleCategoryRows = categoryRows
    .filter((row) => `${row.name} ${row.titles.join(" ")}`.toLocaleLowerCase().includes(categoryQuery))
    .sort((a, b) => categorySort === "most-used"
      ? b.used - a.used || a.name.localeCompare(b.name)
      : categorySort === "type"
        ? Number(b.builtIn) - Number(a.builtIn) || a.name.localeCompare(b.name)
        : a.name.localeCompare(b.name));
  const categoryPageIndex = Math.min(categoryPage, Math.max(0, Math.ceil(visibleCategoryRows.length / categoryPageSize) - 1));
  const categoryPageRows = pageRecords(visibleCategoryRows, categoryPageIndex, categoryPageSize);
  const categoryTitlesPreview = (titles: string[]) => titles.length > 2 ? `${titles.slice(0, 2).join(", ")} +${titles.length - 2} more` : titles.join(", ");
''')

# rename / remove handlers
rep('  function changeCalendarMonth(offset: number) {',
'''  async function renameHabitCategory(entry: string) {
    const renamed = window.prompt(`Rename the "${entry}" category`, entry)?.trim();
    if (!renamed || renamed === entry) return;
    if (renamed.length > 80 || habitCategories.some((name) => name !== entry && name.toLocaleLowerCase() === renamed.toLocaleLowerCase())) {
      setCategoryError("Enter a unique category name (up to 80 characters).");
      setCategoryMessage("");
      return;
    }
    setCategorySaving(true);
    setCategoryError("");
    setCategoryMessage("");
    try {
      await onSaveCategories(categories.includes(entry) ? categories.map((name) => name === entry ? renamed : name) : [...categories, renamed]);
      habits.filter((habit) => habit.category === entry).forEach((habit) => onSaveHabit({ ...habit, category: renamed }, habit.id));
      setCategoryMessage(`Renamed "${entry}" to "${renamed}". Habits in this category moved with it.`);
    } catch (caught) {
      setCategoryError(caught instanceof Error ? caught.message : "Could not rename this category.");
    } finally {
      setCategorySaving(false);
    }
  }

  async function removeHabitCategory(entry: string) {
    if (!window.confirm(`Remove the "${entry}" category? No habit uses it.`)) return;
    setCategorySaving(true);
    setCategoryError("");
    setCategoryMessage("");
    try {
      await onSaveCategories(categories.filter((name) => name !== entry));
      setCategoryMessage(`Removed "${entry}".`);
    } catch (caught) {
      setCategoryError(caught instanceof Error ? caught.message : "Could not remove this category.");
    } finally {
      setCategorySaving(false);
    }
  }

  const renderCategoryActions = (row: { name: string; builtIn: boolean; used: number }) => <>
    <button type="button" className="icon-button" aria-label={`Rename ${row.name} category`} title={row.builtIn ? "Built-in categories cannot be renamed" : "Rename category"} disabled={row.builtIn || categorySaving} onClick={() => void renameHabitCategory(row.name)}><Pencil size={14} /></button>
    <button type="button" className="icon-button" aria-label={`Remove ${row.name} category`} title={row.builtIn ? "Built-in categories cannot be removed" : row.used ? "Move its habits to another category first" : "Remove category"} disabled={row.builtIn || row.used > 0 || categorySaving} onClick={() => void removeHabitCategory(row.name)}><Archive size={14} /></button>
  </>;

  function changeCalendarMonth(offset: number) {''')

# tab button
rep('      <Button variant={activeTab === "reflections" ? "primary" : "outline"} aria-pressed={activeTab === "reflections"} onClick={() => setActiveTab("reflections")}>',
    '      <Button variant={activeTab === "categories" ? "primary" : "outline"} aria-pressed={activeTab === "categories"} onClick={() => setActiveTab("categories")}><ListChecks size={14} />Categories <Badge>{habitCategories.length}</Badge></Button>\n      <Button variant={activeTab === "reflections" ? "primary" : "outline"} aria-pressed={activeTab === "reflections"} onClick={() => setActiveTab("reflections")}>')

# remove the old categories card from the tracker tab
lines = s.split('\n')
start = [i for i, l in enumerate(lines) if l == '      <Card className="mindful-category-manager">']
assert len(start) == 1
i = start[0]
j = next(k for k in range(i + 1, i + 12) if lines[k] == '      </Card>')
assert j - i == 6, (i, j)
del lines[i:j + 1]
s = '\n'.join(lines)

# new Categories tab
NEW_TAB = '''    {activeTab === "categories" && <>
      <div className="toolbar filter-toolbar shopping-filter-toolbar master-filter-toolbar">
        <div className="search-wrap"><Search size={15} /><Input aria-label="Search habit categories" placeholder="Search categories or habits..." value={categorySearch} onChange={(event) => { setCategorySearch(event.target.value); setCategoryPage(0); }} /></div>
        <FilterDrawer label="Search & sort" activeCount={Number(categorySort !== "name")}>
          <Field label="Sort by"><Select aria-label="Sort habit categories" value={categorySort} onChange={(event) => { setCategorySort(event.target.value); setCategoryPage(0); }}><option value="name">Name (A–Z)</option><option value="most-used">Most habits</option><option value="type">Built-in first</option></Select></Field>
        </FilterDrawer>
        <RecordViewToggle value={categoryView} onChange={(nextView) => { setCategoryView(nextView); setCategoryPage(0); }} label="Habit categories" screen="mind-habit-categories" settings={{ search: categorySearch, sortBy: categorySort, pageSize: String(categoryPageSize) }} />
        <Badge>{visibleCategoryRows.length} {visibleCategoryRows.length === 1 ? "category" : "categories"}</Badge>
      </div>
      <Card className="mindful-category-manager">
        <div className="card-head"><div><h2 className="section-title">Add a category</h2><p className="section-description">Built-in categories are always available. Add your own to group habits your way.</p></div></div>
        <form className="inline-form" onSubmit={(event) => void addHabitCategory(event)}><Field label="New custom category"><Input required maxLength={80} placeholder="e.g. Morning routine" value={newCategory} disabled={categorySaving} onChange={(event) => { setNewCategory(event.target.value); setCategoryError(""); setCategoryMessage(""); }} /></Field><Button type="submit" disabled={categorySaving}>{categorySaving ? "Saving…" : "Add category"}</Button></form>
        {categoryError && <div className="alert alert-error" role="alert">{categoryError}</div>}
        {categoryMessage && <div className="alert alert-success" role="status">{categoryMessage}</div>}
      </Card>
      <Card>
        <div className="card-head"><div><h2 className="section-title">Habit categories</h2><p className="section-description">Rename or remove custom categories. A category can be removed once no habit uses it.</p></div></div>
        {visibleCategoryRows.length ? categoryView === "table"
          ? <div className="master-table-scroll"><table className="data-table mobile-card-table"><thead><tr><th>Category</th><th>Type</th><th>Habits</th><th><span className="sr-only">Actions</span></th></tr></thead><tbody>{categoryPageRows.map((row) => <tr key={row.name}><td data-label="Category"><strong>{row.name}</strong></td><td data-label="Type"><Badge tone={row.builtIn ? "neutral" : "green"}>{row.builtIn ? "Built-in" : "Custom"}</Badge></td><td data-label="Habits"><div className="table-primary">{row.used}</div>{row.titles.length > 0 && <div className="table-secondary">{categoryTitlesPreview(row.titles)}</div>}</td><td data-label="Actions"><div className="table-actions">{renderCategoryActions(row)}</div></td></tr>)}</tbody></table></div>
          : <div className={`master-entry-list ${categoryView === "grid" ? "master-record-grid" : ""}`}>{categoryPageRows.map((row) => <div className="master-entry" key={row.name}><div className="recent-info"><div className="recent-name">{row.name} <Badge tone={row.builtIn ? "neutral" : "green"}>{row.builtIn ? "Built-in" : "Custom"}</Badge></div><div className="recent-meta">{row.used} {row.used === 1 ? "habit" : "habits"}{row.titles.length > 0 ? ` · ${categoryTitlesPreview(row.titles)}` : ""}</div></div>{renderCategoryActions(row)}</div>)}</div>
          : <p className="section-description">No categories match the search.</p>}
      </Card>
      {visibleCategoryRows.length > 0 && <ReportPagination count={visibleCategoryRows.length} page={categoryPageIndex} pageSize={categoryPageSize} onPageChange={setCategoryPage} onPageSizeChange={(size) => { setCategoryPageSize(size); setCategoryPage(0); }} className="shopping-pagination master-pagination" />}
    </>}
'''
rep('    {activeTab === "calendar" && <>\n      <Card className="mindful-calendar-card">', NEW_TAB + '    {activeTab === "calendar" && <>\n      <Card className="mindful-calendar-card">')
open(p, 'w', encoding='utf-8').write(s)
