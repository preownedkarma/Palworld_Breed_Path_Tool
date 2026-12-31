# Palworld Breed Path Tool

Pick a Pal and the passives you want. The planner reads a Palworld server backup, looks for parents in your roster, and shows the breeding steps in a map. Each guild member runs their own copy on Windows and opens it in a web browser.

## Before you start

- Use a 64-bit Windows PC with an Intel or AMD processor.
- Have a downloaded **server world backup** from your guild. If you have only your player `.sav` file, ask the server admin for the world backup with `Level.sav` and the matching `Players` folder.
- For a private GitHub repository, sign in to GitHub with the account that accepted the guild invitation.

## 1. Install the Windows prerequisites

1. Follow Microsoft’s **MSI** instructions to install **PowerShell 7.5 or newer**. Choose the `win-x64.msi` installer. [Microsoft’s PowerShell installation guide](https://learn.microsoft.com/en-us/powershell/scripting/install/install-powershell-on-windows#installing-the-msi-package)
2. Install the current **LTS** version of **Node.js**. Choose **Windows**, **x64**, and the **Windows Installer (.msi)**. The default installer choices work. [Download Node.js](https://nodejs.org/en/download)
3. Install the **Microsoft Visual C++ Redistributable (x64)** for the native save decompressor. If Windows already has the package, continue to the next section. [Download from Microsoft](https://learn.microsoft.com/en-us/cpp/windows/latest-supported-vc-redist/#latest-supported-redistributable-version)

## 2. Download and extract the tool

1. Open the repository, select **Code → Download ZIP**, and save the download. [Palworld Breed Path Tool on GitHub](https://github.com/preownedkarma/Palworld_Breed_Path_Tool)
2. In File Explorer, right-click the downloaded ZIP and choose **Extract All**. Extract it somewhere you can keep it, such as **Documents**.
3. Open the extracted folder that contains `Start Planner.cmd`. Windows may display it as **Start Planner** with the file type **Windows Command Script**. This is your tool folder.

## 3. Add the PalCalc files

1. Download the **PalCalc-NoBundle.zip** asset for PalCalc **v1.23.2**. [Download PalCalc-NoBundle.zip](https://github.com/tylercamp/palcalc/releases/download/v1.23.2/PalCalc-NoBundle.zip)
2. In the tool folder, create a new folder named `PalCalc`.
3. Right-click `PalCalc-NoBundle.zip` and choose **Extract All**. Browse to the `PalCalc` folder you just created and extract into it.
4. Open `PalCalc`. You should see `PalCalc.UI.dll` and `PalCalc.Model.dll` directly inside it. If you see a folder named `PalCalc-NoBundle` instead, open it and move its contents up into `PalCalc`.

Use this layout to check the installation.

```text
Palworld_Breed_Path_Tool/
  Start Planner.cmd
  Start-Planner.ps1
  PalCalc/
    PalCalc.UI.dll
    PalCalc.Model.dll
    PalCalc.SaveReader.dll
    PalCalc.Solver.dll
    ... other files from the PalCalc ZIP
```

## 4. Start the planner and load your save

1. Double-click **Start Planner.cmd**. Leave its console window open. Your browser should open the planner at [127.0.0.1:8765](http://127.0.0.1:8765/).
2. If the server backup is a ZIP, extract it. In File Explorer, open the folder where **both** `Level.sav` and `Players` are visible side by side. Click the address bar, then press **Ctrl+C** to copy that folder path.
3. In the planner, open **Save and players → Add save**. Paste the folder path into **World folder**. Give the save a friendly name if you like, then click **Add save** and wait for the player list.
4. Check your character’s name. Check more than one character to search a combined roster. **Include shared guild-base Pals** adds Pals at bases belonging to the selected characters’ guilds.
5. Search the **Pal index** by name or number and choose your target. Select up to four required passives and click **Find breeding path**. Click a Pal on the map to see its location and passive effects.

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
| **Pin parent** | Requires one exact Pal from the save. Search by name, level, or sex. A pin clears when the save or roster changes. |
| **Allow Pal Surgery** | Plans eligible passive changes within your gold budget. Enable consumable implants if you can use them. The map lists replacements, costs, and unlocks. |
| **Show missing Pals if no route is found** | After the owned-roster search, tries a path with up to three additional wild parents. The map shows the species, sex, and passives needed. |
| **Save path** | Stores the map, parent locations, passives, and estimates in the local `saved-paths` folder. Open **Saved Paths** to see it again. |

Hover over a passive to read its effect. Drag the map to pan, scroll to zoom, or use **Fit map** to bring the whole route into view.

## If something doesn’t work

| What you see | What to check |
| --- | --- |
| GitHub says **404** or the repository is unavailable | Sign in with the GitHub account that has access. Ask the guild admin to confirm your invitation. |
| The launcher asks for PowerShell or Node.js | Finish step 1, close the console, and open **Start Planner.cmd** again. |
| PowerShell says a script from the download is unsigned | If you trust the ZIP you downloaded from the guild repository, right-click that ZIP → **Properties** → **Unblock** if available. Extract it into a fresh folder and repeat step 3. On a managed workstation, ask your administrator about script policy. |
| The launcher can’t find PalCalc | Compare your folder with the example in step 3. The `.dll` files belong one folder down in `PalCalc`. |
| A save fails to open with a `libooz` or `VCRUNTIME140.dll` error | Check that the Visual C++ x64 Redistributable is installed and that you extracted the entire PalCalc ZIP. |
| The browser says it can’t connect | Check that the launcher console is open. If it shows a port conflict, close the other planner window and try again. |
| **Add save** can’t read the folder | Open the folder in File Explorer. Check for `Level.sav` and the `Players` folder from the **same** backup. Some ZIPs contain an extra folder level. |
| A Pal you own is missing | Check the selected players and the backup date. For guild-base Pals, check **Include shared guild-base Pals**. Load a newer backup under **Add save** to bring in recent changes. |
| The planner finds no path | Check the selected roster, pinned parent, and required passives. A result applies to the loaded backup and the search limits. |

## Sharing and updates

Share the [GitHub repository link](https://github.com/preownedkarma/Palworld_Breed_Path_Tool) with guildmates. For invitation-only access, use a private repository and invite each member. [GitHub’s collaborator invitation guide](https://docs.github.com/en/account-and-profile/how-tos/account-management/inviting-collaborators-to-a-personal-repository)

The app runs on each guildmate’s PC at its own local browser address. Keep game backups outside the tool folder and share them with the guild through your usual private channel. For a tool update, download the new GitHub ZIP into a fresh folder. Copy over your existing `PalCalc` and `saved-paths` folders if the guide specifies the same PalCalc version. The old folder can serve as a backup until the new copy opens.

## PowerShell commands for advanced users

Run these commands from the tool folder in PowerShell 7, using your own path and character name.

```powershell
.\Find-BreedingPath.ps1 -SavePath 'C:\Palworld\MyGuildWorld' -ListPlayers
.\Find-BreedingPath.ps1 -SavePath 'C:\Palworld\MyGuildWorld' -Player 'YourCharacterName' -Target Anubis -Passive Swift, Runner, Nimble
```

### Credits

The planner uses [PalCalc v1.23.2](https://github.com/tylercamp/palcalc/releases/tag/v1.23.2) for save reading, breeding data, and Pal portraits. This build uses the Palworld 1.1 data included in that release.
