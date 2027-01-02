# Palworld Breed Path Tool

Pick a Pal and the passives you want. The planner reads a Palworld server backup, looks for parents in your roster, and shows the breeding steps in a map. Each guild member runs their own copy on Windows and opens it in a web browser.

## Before you start

- Use a 64-bit Windows PC with an Intel or AMD processor.
- Have a downloaded **server world backup** from your guild. If you have only your player `.sav` file, ask the server admin for the world backup with `Level.sav` and the matching `Players` folder.
- For a private GitHub repository, sign in to GitHub with the account that accepted the guild invitation.

## 1. Download and set up the tool

1. Open the repository, select **Code → Download ZIP**, and save the download. [Palworld Breed Path Tool on GitHub](https://github.com/preownedkarma/Palworld_Breed_Path_Tool)
2. In File Explorer, right-click the ZIP and choose **Extract All**. Extract it somewhere you can keep it, such as **Documents**.
3. Open the extracted folder and double-click **Install Planner.cmd**. File Explorer may show it as **Install Planner** with the type **Windows Command Script**.
4. If the installer asks to unblock the planner scripts, type **Y** and press **Enter** to confirm you downloaded the ZIP from the planner repository. The installer unblocks its own scripts and leaves your PowerShell settings in place.
5. Setup checks the planner engine, Node.js, the Visual C++ Redistributable, and PalCalc. If anything is missing, type **Y** and press **Enter**. Windows may ask for administrator approval for Node.js or the Visual C++ Redistributable. If setup asks you to restart, restart Windows and open **Install Planner.cmd** again.
6. When setup finishes, the planner opens in your browser at [127.0.0.1:8765](http://127.0.0.1:8765/). Leave the console window open while you use it. After the first run, open **Start Planner.cmd** to launch the planner again.

Setup runs with Windows PowerShell 5.x. It tests whether an available 64-bit PowerShell can load PalCalc and read its built-in data. If none can, setup adds a portable engine to the planner folder. This part needs no administrator approval and leaves your installed PowerShell in place.

## 2. Load your save and find a path

1. If the server backup is a ZIP, extract it. In File Explorer, open the folder where **both** `Level.sav` and `Players` are visible side by side. Click the address bar, then press **Ctrl+C** to copy that folder path.
2. In the planner, open **Save and players → Add save**. Paste the folder path into **World folder**. Give the save a friendly name if you like, then click **Add save** and wait for the player list.
3. Check your character’s name. Check more than one character to search a combined roster. **Include shared guild-base Pals** adds Pals at bases belonging to the selected characters’ guilds.
4. Search the **Pal index** by name or number and choose your target. Select up to four required passives and click **Find breeding path**. Click a Pal on the map to see its location and passive effects.

```text
MyGuildWorld/       <- choose this folder in Add save
  Level.sav
  Players/
    ... player .sav files
```

Keep the planner and console open during long searches. Close the console when you’re done. Next time, double-click **Start Planner.cmd** again. The browser remembers your registered saves and player selections for this planner address.

## Use the planning options

| Option | What it does |
| --- | --- |
| **Breed a pair (male + female)** | Finds one male and one female of the selected species with all selected passives on each. The map shows both branches and uses already-owned Pals when they qualify. Surgery and capture limits apply across the pair. |
| **Pin parent** | Requires one exact Pal from the save. Search by name, level, or sex. A pin clears when the save or roster changes. |
| **Allow Pal Surgery** | Plans eligible passive changes within your gold budget. Enable consumable implants if you can use them. The map lists replacements, costs, and unlocks. |
| **Show missing Pals if no route is found** | After the owned-roster search, tries a path with up to three additional wild parents. The map shows the species, sex, and passives needed. |
| **Save path** | Stores the map, parent locations, passives, and estimates in the local `saved-paths` folder. Open **Saved Paths** to see it again. |

Hover over a passive to read its effect. Drag the map to pan, scroll to zoom, or use **Fit map** to bring the whole route into view.

## Base Staffing

1. Open **Base Staffing** and select a game save. Click a numbered pin on the **Palworld Base Map** to select that guild and base, or use the dropdowns. Turn off **All guilds** to show just the selected guild. Use **Fit bases** to bring its pins into view or **Fit world** to see both terrain regions.
2. Select a job under **Work coverage** to see how many assigned Pals can do it and their highest suitability level.
3. Select an assigned Pal to compare against that worker, or leave the selection clear to compare against the base's best assigned Pal for the selected job. Storage replacements are guild members' Pals with a higher suitability level. Use the storage filter to narrow the list. Both lists show each Pal's work levels and passives. The selected job is highlighted. Hover over a passive to read its effect.

The dashboard includes saved work upgrades and shows which jobs were turned off. Coverage counts jobs that were enabled in the backup. **Reload save** reads the folder again after you replace its backup files.

Select a base and click **Rename base** to label it in the picker and on the map. Names are stored in your browser and follow the same base across backups. **Use default name** restores its numbered label.

The terrain images for the Palpagos Islands and World Tree load from Pal Atlas when you open the dashboard. The planner plots base locations locally. If the images are unavailable, the coordinate grid and base pins still work. [Pal Atlas terrain and calibration](https://github.com/Nifrendil/pal-atlas) · [Fast-travel landmark coordinates](https://github.com/Nifrendil/pal-atlas/blob/main/incoming/localization/fast-travel-coords.json)

Under **In storage**, expand **Palboxes** to select individual guild members’ Palboxes. With **Both locations** selected, Dimensional Storage stays in the results while the Palbox filter applies.

Under **Replacement options**, choose **Recommended breeds** for the selected job. The list ranks breedable species by base suitability and suggests passives for work speed or transport movement. Naturally nocturnal species get a different fourth passive. **Plan breeding** opens the breeding page with the chosen species and suggested passives filled in. Review your roster and options, then choose **Find breeding path**.

## If something doesn’t work

| What you see | What to check |
| --- | --- |
| GitHub says **404** or the repository is unavailable | Sign in with the GitHub account that has access. Ask the guild admin to confirm your invitation. |
| The launcher reports a missing prerequisite, or a save fails with a `libooz` or `VCRUNTIME140.dll` error | Run **Install Planner.cmd**. If setup can’t download a dependency, use the manual setup steps below. |
| PowerShell says `Install-Planner.ps1` is **not digitally signed** | Run **Install Planner.cmd** from the latest GitHub download and accept its unblock prompt. With an older download, right-click the original ZIP, choose **Properties → Unblock → Apply**, and extract it into a fresh folder. If a managed PC still blocks the script, ask your administrator about its script policy. [Microsoft’s guide to unblocking downloads](https://learn.microsoft.com/powershell/module/microsoft.powershell.utility/unblock-file) |
| The browser says it can’t connect | Check that the launcher console is open. If it shows a port conflict, close the other planner window and try again. |
| **Add save** can’t read the folder | Open the folder in File Explorer. Check for `Level.sav` and the `Players` folder from the **same** backup. Some ZIPs contain an extra folder level. |
| A Pal you own is missing | Check the selected players and the backup date. For guild-base Pals, check **Include shared guild-base Pals**. Load a newer backup under **Add save** to bring in recent changes. |
| The planner finds no path | Check the selected roster, pinned parent, and required passives. A result applies to the loaded backup and the search limits. |

<details>
<summary>Manual setup if automatic downloads are unavailable</summary>

1. If setup cannot download the portable engine, install **PowerShell 7.6 LTS (x64)**, then rerun **Install Planner.cmd**. [Microsoft’s PowerShell installation guide](https://learn.microsoft.com/en-us/powershell/scripting/install/install-powershell-on-windows#installing-the-msi-package)
2. Install **Node.js LTS** with the x64 Windows MSI. [Download Node.js](https://nodejs.org/en/download)
3. Install the **Microsoft Visual C++ Redistributable (x64)**. [Download from Microsoft](https://learn.microsoft.com/en-us/cpp/windows/latest-supported-vc-redist/#latest-supported-redistributable-version)
4. Download **PalCalc-NoBundle.zip** for **v1.23.2**, then extract it into a folder named `PalCalc` next to **Start Planner.cmd**. Check that `PalCalc.UI.dll` and `libooz.dll` are directly inside `PalCalc`. [Download PalCalc-NoBundle.zip](https://github.com/tylercamp/palcalc/releases/download/v1.23.2/PalCalc-NoBundle.zip)
5. Open **Install Planner.cmd** to confirm setup and launch the planner.

</details>

## Sharing and updates

Share the repository link with guildmates. If the repository is private, invite each guildmate first. [Planner repository](https://github.com/preownedkarma/Palworld_Breed_Path_Tool) · [GitHub’s collaborator invitation guide](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/repository-access-and-collaboration/inviting-collaborators-to-a-personal-repository)

The app runs on each guildmate’s PC at its own local browser address. Keep game backups outside the tool folder and share them with the guild through your usual private channel.

1. Close the planner’s console window. In the same folder as **Start Planner.cmd**, double-click **Update Planner.cmd**.
2. The updater checks GitHub’s `main` branch and lists the planner files that have changed. If the repository is private, install [GitHub CLI](https://cli.github.com/) once and use the account that accepted your invitation when prompted to sign in.
3. Type **Y** and press **Enter** to apply the update. The updater then checks prerequisites in the same window. If anything is missing, type **Y** to install it. Windows may ask for administrator approval for system prerequisites.
4. When the updater says the planner is ready, double-click **Start Planner.cmd** to reopen it. If setup asks for a restart, restart Windows and run **Update Planner.cmd** again. Running the updater again checks prerequisites even if your files already match GitHub. Your game backups, saved paths, and settings stay in place.

If your copy predates **Update Planner.cmd**, download the latest GitHub ZIP, extract it into your existing tool folder, and run **Install Planner.cmd**. If you’re moving from an older updater that only updates files, run **Update Planner.cmd** a second time to check prerequisites with the new version.

## PowerShell commands for advanced users

Run `& '.\Install Planner.cmd' -CheckOnly` from PowerShell in the tool folder to check prerequisites without installing anything or launching the planner.

Run `powershell.exe -NoProfile -File .\Update-Planner.ps1 -CheckOnly` to compare your copy with GitHub without applying changes. For a private repository, sign in to GitHub CLI first.

Run these commands from the tool folder in the PowerShell version that setup found compatible with PalCalc. If setup installed the portable engine, open `.planner-runtime\PowerShell\pwsh.exe` and change to the tool folder first. Use your own path and character name.

```powershell
.\Find-BreedingPath.ps1 -SavePath 'C:\Palworld\MyGuildWorld' -ListPlayers
.\Find-BreedingPath.ps1 -SavePath 'C:\Palworld\MyGuildWorld' -Player 'YourCharacterName' -Target Anubis -Passive Swift, Runner, Nimble
```

### Credits

The planner uses [PalCalc v1.23.2](https://github.com/tylercamp/palcalc/releases/tag/v1.23.2) for save reading, breeding data, and Pal portraits. This build uses the Palworld 1.1 data included in that release.
