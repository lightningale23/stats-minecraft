# Class data

`class-plays-2026-12-04.csv`: 104 plays recorded in class on 2026-12-04 on two
devices (`device` = 1 or 2; device 2 starts at 19:16:14). Same columns as the
stats page's **Export plays**, so **Import plays** on `stats.html` loads it.
Player names are removed.

The `seed` is blank for 45 plays: the spreadsheet stored those seeds as numbers
and rounded them to 15 digits, so the real seed is lost. Every other column is
exact. Each kept seed gives the recorded difficulty (`seed mod 4`), every total
equals the sum of its stage times, and every ticket count matches its total.
