# Desk Pet

A little 3D clay-style buddy for the corner of your screen. It shows what Claude is doing and pops up your notifications.
Pick from 8 characters: red panda, duck, crab, turtle, rabbit, otter, whale and koala.

Right-click the pet → **How your pet reacts…** to see every reaction below on a live pet, with a **Try it** button for each.

Right-click → **Pet settings → Sound** to pick a sound (Chimes, Cute squeaks, Retro 8-bit, Soft bells or Alien chatter) or open **Volume and preview…** for a volume slider and ▶ buttons to hear each one. The pet makes a sound when Claude needs you, when something fails, and for notifications and reminders.

| When…                         | your pet…                                                     |
|-------------------------------|---------------------------------------------------------------|
| you're coding, writing docs or email | types on its little laptop (it follows the app in front)   |
| you're in a terminal or design app   | wears a hard hat and taps a hammer                        |
| you're browsing                      | peers through a magnifying glass                          |
| you're watching videos or gaming     | relaxes                                                   |
| you step away for 3 minutes          | naps until you're back                                    |
| Claude is thinking            | rests a paw on its chin or looks up, under a thought cloud    |
| Claude is writing / generating| types on a little laptop                                      |
| Claude is reading / searching | peers through a magnifying glass                              |
| Claude runs commands          | wears a hard hat and taps a hammer                            |
| Claude needs your answer      | waves, bounces, shows "!" and plays a chime                   |
| something failed              | gets a sweat drop and covers its cheeks                       |
| Claude is done                | cheers with sparkles and a green "Claude is done! ✓" bubble that waits until you click the pet or switch back to Claude |
| a notification arrives        | holds up a phone with the app, sender and message             |
| a calendar event is 30 min away | holds up its phone with the event, time and place (stays up for 5 minutes or until you click) |
| it's 10 PM – 6 AM             | wears a nightcap, droopy eyes, yawns, naps sooner             |
| nothing happens for a while   | small fidgets (wave, stretch, hop), then naps                 |

## Download
Get the newest version from the [Releases page](https://github.com/guffyxd2424/desk-pet/releases/latest):
- **Windows 10/11**: `DeskPet-Setup-<version>.exe`
- **Mac with Apple Silicon (M1–M4)**: `DeskPet-mac-arm64-<version>.zip`
- **Mac with Intel**: `DeskPet-mac-x64-<version>.zip`

Installed pets keep themselves up to date.

## Install on Mac
1. Unzip and drag **Desk Pet.app** into **Applications**.
2. Open it. macOS will say it can't verify the developer. Go to **System Settings → Privacy & Security**, scroll down and click **Open Anyway** (older macOS: right-click the app → Open).
3. The pet appears in the bottom-right corner; its menu is in the menu bar (and on right-click).
4. For notifications (including iPhone ones via iPhone Mirroring), right-click → **Allow notifications (Full Disk Access)…** and switch Desk Pet on.

## Install (Windows 10/11)
1. Run `DeskPet-Setup-2.0.0.exe`. Windows may say "Windows protected your PC" because the app isn't signed: click **More info → Run anyway**.
2. The pet appears in the bottom-right corner. Right-click it → **Pet settings → Character** to choose your buddy.
3. Right-click → **Connect to Claude Code (install hooks)**, then restart any open Claude Code sessions.
4. Optional: right-click → **Start with Windows**.

Uninstall from Settings → Apps → Desk Pet. (Do "Remove Claude Code hooks" first if you connected it.)

## Google Calendar reminders
1. Open [Google Calendar settings](https://calendar.google.com/calendar/u/0/r/settings) (or right-click the pet → **Google Calendar reminders → Find my calendar link**).
2. On the left, under **Settings for my calendars**, click your calendar, scroll to **Integrate calendar** and copy the **Secret address in iCal format**.
3. Right-click the pet → **Google Calendar reminders → Connect (paste calendar link)**.

The pet checks the calendar every 5 minutes and tells you 30 minutes before each timed event (change it to 10, 15 or 60 under **Remind me**). Recurring events count; cancelled and declined events are skipped. All-day events show up on the to-do list (below) instead of the 30-minute reminder. Add more calendars the same way. The link is kept only in the pet's settings file on your computer. Google Tasks don't appear in the calendar link, so only events get reminders.

## To-do list from Google Sheets, Excel and Google Calendar
Your pet shows what's on **today** (and what's coming **tomorrow**) from any sheet you link, plus your Google Calendar.

1. Right-click the pet → **To-do list, Google Sheets and Excel…**
2. Add your links:
   - **Google Sheet:** in Google Sheets pick *File › Share › Publish to web*, keep *Entire document*, click *Publish* and paste that link. Every tab is read.
   - **Excel file on your computer** (also files in your OneDrive folder): click *Choose Excel file*. The pet re-reads it whenever you save.
   - **Excel in OneDrive:** *Share* → *Anyone with the link can view* → *Copy link*, and paste it.
   - **Google Calendar:** paste the calendar's *Secret address in iCal format*.
3. Any columns work. The pet looks for a date column and a name column, and also uses a Time, a Done/Status and a Repeat column if there is one. If it isn't sure, it asks "Is this right?" in the window so you can pick the columns.

Everything is combined into one list: calendar events (📅) and tasks from your sheets and Excel files sit together under Overdue, Today, Tomorrow and This week, with a one-line summary of your day at the top. If the same thing is in your calendar and a sheet (same day, same name), it shows once with both sources.

What you'll see:
- **Today's card** above the pet when the computer starts, the first time it wakes each day, and whenever you click the pet. Up to 4 things, then "and N more"; click the card for the full list.
- **Reminders:** 30 minutes before things with a time (change it in the window), and for things with only a date, the afternoon before (from 4 PM) and the morning of the day.
- **Crossing off:** in the to-do window, click a thing once to cross it out and again to remove it. Crossed out things stop reminding you. Your sheet is never changed.
- Things from the last 14 days that you never crossed out carry over to today as **Overdue**. Rows marked done in the sheet are skipped.

## How it works
- **Claude Code**: "Connect" adds small hooks to `%USERPROFILE%\.claude\settings.json` (a backup is saved as `settings.json.before-redpanda.bak`). Each hook sends the event to the pet on `127.0.0.1:47823`, your own computer only.
- **Notifications**: the pet checks for new Windows notifications every couple of seconds by reading a copy of Windows' notification list (it never changes it). **Phone notifications** come through Windows' **Phone Link** app: pair your phone and turn on its notifications there.
- **Work along with me**: the pet follows the app in front and whether you've typed or moved the mouse in the last 45 seconds. Claude's moments (needs your answer, done, oops) and notifications always take over first, and while Claude is busy its actions win. Nothing is recorded or sent anywhere. Turn it off in the right-click menu.
- **Drag the pet anywhere**: press on it and move the mouse. It remembers where you put it. Right-click → Move to corner puts it back in a corner.
- Click the pet to dismiss a bubble or boop it. Right-click for the menu: character, corner, size, sound, night mode, animation previews, quit.

## Send your own states
```
curl.exe -X POST http://127.0.0.1:47823/state/writing -d "{\"text\":\"Drafting\"}"
curl.exe -X POST http://127.0.0.1:47823/notify -d "{\"app\":\"Build\",\"title\":\"CI\",\"body\":\"Passed\"}"
```
States: idle, thinking, working, writing, reading, asking, done, oops, sleeping.
