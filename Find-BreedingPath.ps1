[CmdletBinding()]
param(
    [string[]]$Player,
    [string]$PlayerIdsJson,
    [switch]$ExcludeGuildBasePals,
    [switch]$ListPlayers,
    [switch]$ListParents,
    [switch]$BaseStaffing,
    [switch]$Catalog,
    [switch]$ProbeEngine,
    [switch]$Json,
    [switch]$BreedingPair,
    [string]$Target,
    [string]$PinnedParentId,
    [switch]$AllowSurgery,
    [switch]$AllowSurgeryImplants,
    [ValidateRange(0, 10000000)] [int]$SurgeryGold = 100000,
    [ValidateRange(0, 3)] [int]$MaxMissingPals = 0,
    [ValidateCount(0, 4)] [string[]]$Passive = @(),
    [string]$PassivesJson,
    [string]$SavePath,
    [ValidateRange(1, 20)] [int]$MaxBreedingSteps = 10
)

$ErrorActionPreference = 'Stop'
if (-not [Environment]::Is64BitProcess) {
    throw 'PalCalc requires a 64-bit process.'
}
foreach ($assembly in 'PalCalc.Model', 'PalCalc.SaveReader', 'PalCalc.Solver') {
    Add-Type -Path (Join-Path $PSScriptRoot "PalCalc\$assembly.dll")
}
$db = [PalCalc.Model.PalDB]::LoadEmbedded()
if ($ProbeEngine) {
    $PSVersionTable.PSVersion.ToString()
    return
}
$localSettingsPath = Join-Path $PSScriptRoot 'planner-local.json'
$localSettings = if (Test-Path -LiteralPath $localSettingsPath -PathType Leaf) {
    Get-Content -LiteralPath $localSettingsPath -Raw | ConvertFrom-Json
}

function Test-WorldFolder([string]$Path) {
    $Path -and (Test-Path -LiteralPath (Join-Path $Path 'Level.sav') -PathType Leaf) -and
        (Test-Path -LiteralPath (Join-Path $Path 'Players') -PathType Container)
}

if (-not $PSBoundParameters.ContainsKey('SavePath')) { $SavePath = $localSettings.savePath }
if (-not $PSBoundParameters.ContainsKey('Player') -and $localSettings.preferredPlayer) { $Player = @($localSettings.preferredPlayer) }

function Format-PalNumber($Id) {
    if ($Id.PalDexNo -ge 10000) { return 'T-{0:00}' -f ($Id.PalDexNo - 9999) }
    $suffix = if ($Id.IsVariant) { 'B' } else { '' }
    '{0:000}{1}' -f $Id.PalDexNo, $suffix
}

function Get-PalDisplayName($Pal) {
    switch ($Pal.InternalName) {
        'ChickenPal_Gold' { 'Golden Chikipi' }
        'PlantSlime_Flower' { 'Gumoss (Flower)' }
        default { $Pal.Name }
    }
}

function Get-ParentId($Instance) {
    '{0}:{1}' -f $Instance.PalInstanceId.PlayerUId, $Instance.PalInstanceId.InstanceId
}

function Read-StaffingWorkSettings($World) {
    $visitorSource = @'
using System;
using System.Collections.Generic;
using PalCalc.SaveReader.FArchive;

public sealed class PlannerWorkSettingsVisitor : IVisitor
{
    public readonly Dictionary<Guid, Worker> Workers = new();
    private readonly bool dimensional;
    private Worker current;

    public PlannerWorkSettingsVisitor(bool dimensional)
        : base(dimensional ? ".SaveParameterArray" : ".worldSaveData.CharacterSaveParameterMap")
    {
        this.dimensional = dimensional;
    }

    public override IEnumerable<IVisitor> VisitMapEntryBegin(string path, int index, MapPropertyMeta meta)
    {
        if (!dimensional) yield return current = new Worker(MatchedPath, ".Key.InstanceId");
    }

    public override IEnumerable<IVisitor> VisitArrayEntryBegin(string path, int index, ArrayPropertyMeta meta)
    {
        if (dimensional) yield return current = new Worker(MatchedPath, ".SaveParameterArray.InstanceId.InstanceId");
    }

    public override void VisitMapEntryEnd(string path, int index, MapPropertyMeta meta)
    {
        if (!dimensional) FinishWorker();
    }

    public override void VisitArrayEntryEnd(string path, int index, ArrayPropertyMeta meta)
    {
        if (dimensional) FinishWorker();
    }

    private void FinishWorker()
    {
        if (current != null && current.Id != Guid.Empty && (current.Bonuses.Count > 0 || current.Disabled.Count > 0))
            Workers[current.Id] = current;
        current = null;
    }

    public sealed class Worker : IVisitor
    {
        private const string BonusList = ".GotWorkSuitabilityAddRankList";
        private const string DisabledList = ".OffWorkSuitabilityList";
        private const string SuitabilityPrefix = "EPalWorkSuitability::";
        private readonly string idPath;
        private string role;
        private int bonus;
        public Guid Id;
        public readonly Dictionary<string, int> Bonuses = new();
        public readonly HashSet<string> Disabled = new();

        public Worker(string root, string id) : base(root) { idPath = root + id; }

        public override bool Matches(string path) => path == idPath ||
            (path.StartsWith(MatchedPath, StringComparison.Ordinal) &&
             (path.Contains(BonusList, StringComparison.Ordinal) || path.EndsWith(DisabledList, StringComparison.Ordinal)));

        public override void VisitGuid(string path, Guid value)
        {
            if (path == idPath) Id = value;
        }

        public override void VisitString(string path, string value)
        {
            if (!value.StartsWith(SuitabilityPrefix, StringComparison.Ordinal)) return;
            var key = value.Substring(SuitabilityPrefix.Length);
            if (path.EndsWith(DisabledList, StringComparison.Ordinal)) Disabled.Add(key);
            if (path.EndsWith(".WorkSuitability", StringComparison.Ordinal)) role = key;
        }

        public override void VisitInt(string path, int value) => ReadBonus(path, value);
        public override void VisitByte(string path, byte value) => ReadBonus(path, value);

        private void ReadBonus(string path, int value)
        {
            if (path.EndsWith(".Rank", StringComparison.Ordinal)) bonus = value;
        }

        public override void VisitArrayEntryEnd(string path, int index, ArrayPropertyMeta meta)
        {
            if (!path.EndsWith(BonusList, StringComparison.Ordinal)) return;
            if (role != null) Bonuses[role] = bonus;
            role = null;
            bonus = 0;
        }
    }
}
'@
    try {
        if (-not ('PlannerWorkSettingsVisitor' -as [type])) {
            Add-Type -TypeDefinition $visitorSource -CompilerOptions '/nowarn:1701' -ReferencedAssemblies @(
                [PalCalc.SaveReader.FArchive.IVisitor].Assembly.Location, 'System.Runtime.dll', 'System.Collections.dll'
            )
        }
        $entries = @{}
        $files = @($World.Level) + @($World.Players.DimensionalPalStorageSaveFile | Where-Object { $_ -and $_.Exists })
        foreach ($file in $files) {
            $visitor = [PlannerWorkSettingsVisitor]::new($file -is [PalCalc.SaveReader.SaveFile.PlayersDpsSaveFile])
            $method = $file.GetType().GetMethod('VisitGvas', [Reflection.BindingFlags]'NonPublic,Instance')
            $null = $method.Invoke($file, [object[]]@(,([PalCalc.SaveReader.FArchive.IVisitor[]]@($visitor))))
            foreach ($pair in $visitor.Workers.GetEnumerator()) { $entries[[string]$pair.Key] = $pair.Value }
        }
        @{ Available = $true; Entries = $entries }
    } catch {
        [Console]::Error.WriteLine("Could not read saved work settings: $($_.Exception.Message)")
        @{ Available = $false; Entries = @{} }
    }
}

$workRoleKeys = @{
    EmitFlame = 'Kindling'; Watering = 'Watering'; Seeding = 'Planting'; GenerateElectricity = 'GenerateElectricity'
    Handcraft = 'Handiwork'; Collection = 'Gathering'; Deforest = 'Lumbering'; Mining = 'Mining'
    ProductMedicine = 'MedicineProduction'; Cool = 'Cooling'; Transport = 'Transporting'; MonsterFarm = 'Farming'
}

function Convert-StaffingPal($Instance, $Owner, $Settings) {
    $work = @{}
    foreach ($role in $Instance.Pal.WorkSuitability.GetEnumerator()) {
        if ($role.Value -gt 0) { $work[[string]$role.Key] = $role.Value }
    }
    $saved = $Settings.Entries[[string]$Instance.PalInstanceId.InstanceId]
    if ($saved) {
        foreach ($bonus in $saved.Bonuses.GetEnumerator()) {
            $role = $workRoleKeys[$bonus.Key]
            if ($role -and $bonus.Value -gt 0) { $work[$role] = [int]$work[$role] + $bonus.Value }
        }
    }
    if ($Instance.Rank -ge 5) {
        foreach ($role in @($work.Keys)) { $work[$role]++ }
    }
    foreach ($role in @($work.Keys)) { $work[$role] = [Math]::Min(10, $work[$role]) }
    @{
        id = Get-ParentId $Instance
        species = Get-PalDisplayName $Instance.Pal
        key = $Instance.Pal.InternalName
        level = $Instance.Level
        nickname = $Instance.NickName
        owner = $Owner
        location = [string]$Instance.Location.Type
        slot = $Instance.Location.Index
        work = $work
        disabledWork = @(if ($saved) {
            foreach ($key in $saved.Disabled) { if ($workRoleKeys[$key]) { $workRoleKeys[$key] } }
        })
        passives = @($Instance.PassiveSkills | ForEach-Object Name)
    }
}

function Get-WorkerRecommendations($Database) {
    $breeding = [PalCalc.Model.PalBreedingDB]::LoadEmbedded($Database)
    $breedable = @($Database.Pals | Where-Object { $breeding.BreedingRowsByChild.Contains($_) })
    $skillNames = @{}
    foreach ($skill in $Database.StandardPassiveSkills) { $skillNames[$skill.InternalName] = $skill.Name }
    $recommendations = @{}
    foreach ($role in [Enum]::GetValues([PalCalc.Model.WorkType])) {
        $transport = $role -eq [PalCalc.Model.WorkType]::Transporting
        $ranked = $breedable | Where-Object { $_.WorkSuitability[$role] -gt 0 } | Sort-Object `
            @{ Expression = { $_.WorkSuitability[$role] }; Descending = $true },
            @{ Expression = { if ($transport) { $_.TransportSpeed } else { $_.CraftSpeed } }; Descending = $true },
            @{ Expression = { $_.Nocturnal }; Descending = $true }, Name, InternalName
        if ($role -ne [PalCalc.Model.WorkType]::Farming) { $ranked = $ranked | Select-Object -First 5 }
        $recommendations[[string]$role] = @($ranked | ForEach-Object {
            $pal = $_
            $skills = if ($transport) {
                'WorldTree_MoveSpeed', 'MoveSpeed_up_3', 'MoveSpeed_up_2'
            } else {
                'WorldTree_CraftSpeed', 'CraftSpeed_up3', 'CraftSpeed_up2'
            }
            $skills += if (-not $pal.Nocturnal) { 'Nocturnal' } elseif ($transport) { 'Legend' } else { 'PAL_CorporateSlave' }
            @{
                key = $pal.InternalName
                name = Get-PalDisplayName $pal
                number = Format-PalNumber $pal.Id
                level = $pal.WorkSuitability[$role]
                nocturnal = $pal.Nocturnal
                passives = @($skills | ForEach-Object { if ($skillNames[$_]) { $skillNames[$_] } })
            }
        })
    }
    $recommendations
}

function Get-BaseStaffing($Characters, $World, $Database) {
    $workSettings = Read-StaffingWorkSettings $World
    $assignments = @{}
    $reserves = @{}
    $playerById = @{}
    $storageOwner = @{}
    foreach ($playerRecord in $Characters.Players) {
        $playerById[[string]$playerRecord.PlayerId] = $playerRecord
        foreach ($container in $playerRecord.PalboxContainerId, $playerRecord.DimensionalPalStorageContainerId) {
            if ($container -and $container -ne [string][guid]::Empty) { $storageOwner[[string]$container] = $playerRecord }
        }
    }
    foreach ($palRecord in $Characters.Pals) {
        $container = [string]$palRecord.Location.ContainerId
        $owner = $playerById[[string]$palRecord.OwnerPlayerId]
        if ($palRecord.Location.Type -eq 'Base' -and $container) {
            if (-not $assignments.ContainsKey($container)) { $assignments[$container] = [Collections.Generic.List[object]]::new() }
            $assignments[$container].Add((Convert-StaffingPal $palRecord $owner.Name $workSettings))
        } elseif ($palRecord.Location.Type -in 'Palbox', 'DimensionalPalStorage' -and -not $palRecord.IsOnExpedition) {
            if ($storageOwner.ContainsKey($container)) { $owner = $storageOwner[$container] }
            if ($owner) {
                $id = [string]$owner.PlayerId
                if (-not $reserves.ContainsKey($id)) { $reserves[$id] = [Collections.Generic.List[object]]::new() }
                $reserve = Convert-StaffingPal $palRecord $owner.Name $workSettings
                if ($palRecord.Location.Type -eq 'Palbox') { $reserve.palboxOwnerId = $id }
                $reserves[$id].Add($reserve)
            }
        }
    }

    @{
        savedAt = $World.Level.LastModified.ToUniversalTime().ToString('o')
        savedWorkSettings = $workSettings.Available
        recommendations = Get-WorkerRecommendations $Database
        guilds = @($Characters.Guilds | Sort-Object Name | ForEach-Object {
            $guild = $_
            $guildId = [string]$guild.Id
            $memberIds = @(@($guild.OwnerId) + @($guild.MemberIds) | ForEach-Object { [string]$_ } | Select-Object -Unique)
            $baseRecords = @($Characters.Bases | Where-Object { [string]$_.OwnerGuildId -eq $guildId } |
                Sort-Object { $_.Position.X }, { $_.Position.Y }, Id)
            @{
                id = $guildId
                name = $guild.Name
                memberIds = $memberIds
                bases = @($baseRecords | ForEach-Object {
                    $base = $_
                    $container = if ($base.Container) { [string]$base.Container.Id } else { '' }
                    @{
                        id = [string]$base.Id
                        x = $base.Position.X
                        y = $base.Position.Y
                        workers = @($assignments[$container] | Sort-Object { $_.slot }, { $_.species })
                    }
                })
                reserves = @(foreach ($memberId in $memberIds) { $reserves[$memberId] | Where-Object { $_ } })
            }
        })
    }
}

function Get-SurgeryRequirement($Skill) {
    if ($Skill.SurgeryRequiredItem) {
        @{
            id = $Skill.SurgeryRequiredItem
            name = "Implant: $($Skill.Name)"
            consumable = $Skill.SurgeryRequiredItem.StartsWith('PalPassiveSkillChange_Consumable_', [StringComparison]::Ordinal)
        }
    }
}

if ($Catalog) {
    @{
        defaultSaveAvailable = Test-WorldFolder $localSettings.savePath
        preferredPlayer = $localSettings.preferredPlayer
        species = @($db.Pals | ForEach-Object Name | Sort-Object -Unique)
        palIndex = @($db.Pals | Sort-Object { $_.Id.PalDexNo }, { $_.Id.IsVariant } | ForEach-Object {
            @{ key = $_.InternalName; name = (Get-PalDisplayName $_); number = (Format-PalNumber $_.Id) }
        })
        passives = @($db.StandardPassiveSkills | ForEach-Object Name | Sort-Object -Unique)
        passiveRanks = @($db.PassiveSkills | ForEach-Object { @{ name = $_.Name; rank = $_.Rank; description = $_.Description } })
    } | ConvertTo-Json -Compress
    return
}
if (-not (Test-WorldFolder $SavePath)) {
    throw 'Use -SavePath with the world folder containing Level.sav and Players.'
}
if ($PSBoundParameters.ContainsKey('PassivesJson')) {
    $Passive = @($PassivesJson | ConvertFrom-Json)
    if ($Passive.Count -gt 4) { throw 'Select up to four passives.' }
}
$gameSettings = [PalCalc.Model.GameSettings]::Defaults
$world = [PalCalc.SaveReader.StandardSaveGame]::new($SavePath)
$characters = $world.Level.ReadCharacterData($db, $gameSettings, $world.Players, $null)

if ($BaseStaffing) {
    Get-BaseStaffing $characters $world $db | ConvertTo-Json -Depth 10 -Compress
    return
}

if ($ListPlayers) {
    $availablePlayers = $characters.Players | Sort-Object Name
    if ($Json) {
        @{
            players = @($availablePlayers | ForEach-Object { @{ name = $_.Name; id = [string]$_.PlayerId; level = $_.Level } })
        } | ConvertTo-Json -Depth 5 -Compress
    } else {
        $availablePlayers | Select-Object Name, PlayerId
    }
    return
}

$byId = $PSBoundParameters.ContainsKey('PlayerIdsJson')
if ($byId) { $Player = @($PlayerIdsJson | ConvertFrom-Json) }
if (-not $Player.Count -and -not $byId -and $characters.Players.Count -eq 1) { $Player = @($characters.Players[0].Name) }
if (-not $Player.Count) { throw 'Select at least one character. Use -ListPlayers to see the names or IDs.' }
$owners = [Collections.Generic.Dictionary[string,string]]::new([StringComparer]::OrdinalIgnoreCase)
foreach ($selection in $Player) {
    $matchingPlayers = @($characters.Players | Where-Object { [string]$_.PlayerId -eq $selection -or (-not $byId -and $_.Name -eq $selection) })
    if ($matchingPlayers.Count -ne 1) {
        throw "Select a unique character by PlayerId. The character '$selection' could not be matched."
    }
    $owners[[string]$matchingPlayers[0].PlayerId] = $matchingPlayers[0].Name
}
$ownerNames = $owners.Values -join ', '
$playerNames = @{}
foreach ($playerRecord in $characters.Players) {
    $playerNames[[string]$playerRecord.PlayerId] = $playerRecord.Name
}
$guildBaseContainers = @{}
if (-not $ExcludeGuildBasePals) {
    $selectedGuilds = @{}
    foreach ($guild in $characters.Guilds) {
        if ($owners.ContainsKey([string]$guild.OwnerId) -or @($guild.MemberIds | Where-Object { $owners.ContainsKey([string]$_) }).Count) {
            $selectedGuilds[[string]$guild.Id] = $guild.Name
        }
    }
    foreach ($baseRecord in $characters.Bases) {
        $guildId = [string]$baseRecord.OwnerGuildId
        if ($baseRecord.Container -and $selectedGuilds.ContainsKey($guildId)) {
            $guildBaseContainers[[string]$baseRecord.Container.Id] = $selectedGuilds[$guildId]
        }
    }
}
$roster = $characters.Pals.FindAll([Predicate[PalCalc.Model.PalInstance]]{
    param($pal)
    -not $pal.IsOnExpedition -and ($owners.ContainsKey([string]$pal.OwnerPlayerId) -or
        ($pal.Location.Type -eq 'Base' -and $guildBaseContainers.ContainsKey([string]$pal.Location.ContainerId)))
})

function Get-OwnedParent($Instance) {
    @{
        id = Get-ParentId $Instance
        species = Get-PalDisplayName $Instance.Pal
        key = $Instance.Pal.InternalName
        number = Format-PalNumber $Instance.Pal.Id
        gender = [string]$Instance.Gender
        level = $Instance.Level
        nickname = $Instance.NickName
        owner = $playerNames[[string]$Instance.OwnerPlayerId]
        location = $Instance.Location.ToString()
        passives = @($Instance.PassiveSkills | ForEach-Object Name)
        guild = if ($Instance.Location.Type -eq 'Base') { $guildBaseContainers[[string]$Instance.Location.ContainerId] }
    }
}

if ($ListParents) {
    @{ parents = @($roster | Where-Object { $_.Gender -in 'MALE', 'FEMALE' } | ForEach-Object { Get-OwnedParent $_ }) } |
        ConvertTo-Json -Depth 6 -Compress
    return
}
if (-not $Target) {
    $roster | Group-Object { $_.Pal.Name } | Sort-Object Name | Select-Object Name, Count
    return
}
if ($roster.Count -eq 0 -and $MaxMissingPals -eq 0) { throw "No available Pals found for $ownerNames." }
$pinnedParent = $null
if ($PinnedParentId) {
    $matches = @($roster | Where-Object { (Get-ParentId $_) -eq $PinnedParentId -and $_.Gender -in 'MALE', 'FEMALE' })
    if ($matches.Count -ne 1) {
        if ($Json) { @{ error = 'The pinned Pal is unavailable in this roster. Choose a parent from the current save.' } | ConvertTo-Json -Compress; return }
        throw 'The pinned Pal is unavailable in this roster.'
    }
    $pinnedParent = $matches[0]
}

$species = @($db.Pals | Where-Object InternalName -eq $Target)
if ($species.Count -eq 0) { $species = @($db.Pals | Where-Object Name -eq $Target) }
if ($species.Count -ne 1) { throw "Unknown or ambiguous target species '$Target'. Use its exact in-game name." }
$required = [System.Collections.Generic.List[PalCalc.Model.PassiveSkill]]::new()
foreach ($name in $Passive) {
    $normalized = $name.Trim().Replace([char]0x2019, [char]0x27)
    $skills = @($db.StandardPassiveSkills | Where-Object { $_.Name.Replace([char]0x2019, [char]0x27) -eq $normalized })
    if ($skills.Count -ne 1) { throw "Unknown or ambiguous passive '$name'. Use its exact in-game name." }
    if ($required.Contains($skills[0])) { throw "Passive '$name' was selected more than once." }
    $required.Add($skills[0])
}

$targetPal = [PalCalc.Solver.PalSpecifier]::new()
$targetPal.Pal = $species[0]
$targetPal.RequiredPassives = $required
if ($BreedingPair) {
    $genderOdds = $db.BreedingGenderProbability[$targetPal.Pal]
    if ($genderOdds -and ($genderOdds[[PalCalc.Model.PalGender]::MALE] -le 0 -or $genderOdds[[PalCalc.Model.PalGender]::FEMALE] -le 0)) {
        $message = "$(Get-PalDisplayName $targetPal.Pal) cannot produce both a male and a female. Choose another Pal or search for a single target."
        if ($Json) { @{ error = $message } | ConvertTo-Json -Compress; return }
        throw $message
    }
}
$emptyPals = [System.Collections.Generic.List[PalCalc.Model.Pal]]::new()
$surgeryPassives = [System.Collections.Generic.List[PalCalc.Model.PassiveSkill]]::new()
$surgeryBudget = if ($AllowSurgery) { $SurgeryGold } else { 0 }
if ($AllowSurgery) {
    foreach ($skill in $required) {
        $item = Get-SurgeryRequirement $skill
        if ($skill.SupportsSurgery -and $skill.SurgeryCost -le $surgeryBudget -and ($AllowSurgeryImplants -or -not $item.consumable)) {
            $surgeryPassives.Add($skill)
        }
    }
}
$breedingDatabase = [PalCalc.Model.PalBreedingDB]::LoadEmbedded($db)
$wildSpecies = [PalCalc.Model.Pal[]]@($db.Pals | Where-Object { $null -ne $_.MinWildLevel })

function Test-PinnedAncestor($Reference) {
    if ($Reference -is [PalCalc.Solver.PalReference.OwnedPalReference]) {
        return (Get-ParentId $Reference.UnderlyingInstance) -eq $PinnedParentId
    }
    if ($Reference -is [PalCalc.Solver.PalReference.BredPalReference]) {
        return (Test-PinnedAncestor $Reference.Parent1) -or (Test-PinnedAncestor $Reference.Parent2)
    }
    if ($Reference -is [PalCalc.Solver.PalReference.SurgeryTablePalReference]) {
        return Test-PinnedAncestor $Reference.Input
    }
    # A selectable male/female alternative cannot guarantee the pinned individual.
    return $false
}

function Find-Route([PalCalc.Model.PalInstance[]]$Candidates, [int]$Steps, [Threading.CancellationToken]$Token, [int]$WildLimit) {
    if ($Token.IsCancellationRequested -or ($Candidates.Count -eq 0 -and $WildLimit -eq 0)) { return }
    [PalCalc.Model.Pal[]]$allowedWildSpecies = @()
    if ($WildLimit -gt 0) { $allowedWildSpecies = $wildSpecies }
    $settings = [PalCalc.Solver.BreedingSolverSettings]::new(
        $db, $breedingDatabase, $gameSettings, $Candidates, [PalCalc.Solver.ResultPruning.ResultPruningPolicy]::Default,
        $Steps, $Steps, $WildLimit, $allowedWildSpecies, $emptyPals, 4, 1,
        [TimeSpan]::MaxValue, 0, $surgeryBudget, $surgeryPassives, $false, $false,
        [PalCalc.Solver.SpecialCakePolicy]::Never, $false
    )
    $request = [PalCalc.Solver.BreedingSolverRequest]::new($targetPal, $settings)
    $solver = [PalCalc.Solver.BreedingSolver]::new()
    $result = $solver.Solve($request, [PalCalc.Solver.SolverStateController]::new($Token))
    $matches = $result.Results
    if ($BreedingPair) { $matches = $matches | Where-Object Gender -eq $targetPal.RequiredGender }
    if ($pinnedParent) {
        $matches = $matches | Where-Object {
            $_.NumTotalBreedingSteps -gt 0 -and (Test-PinnedAncestor $_)
        }
    } elseif ($result.IsCanceled -and -not $Token.IsCancellationRequested) {
        throw 'The breeding search was canceled.'
    }
    $matches | Where-Object { $_.TotalCost -le $surgeryBudget } |
        Sort-Object BreedingEffort, NumTotalEggs, NumTotalBreedingSteps, TotalCost | Select-Object -First 1
}

function Find-Plan([int]$WildLimit, [Threading.CancellationToken]$Token) {
    if (-not $pinnedParent) {
        if ($WildLimit -eq 0 -and ($surgeryPassives.Count -gt 0 -or $BreedingPair)) {
            $ownedTargets = @($roster | Where-Object { $_.Pal.Id -eq $targetPal.Pal.Id })
            $direct = Find-Route $ownedTargets 0 $Token 0
            if ($direct) { return $direct }
        }
        if ($WildLimit -gt 0 -and $MaxBreedingSteps -gt 1) {
            $directPair = Find-Route $roster 1 $Token $WildLimit
            if ($directPair) { return $directPair }
        }
        return Find-Route $roster $MaxBreedingSteps $Token $WildLimit
    }
    $shortSearch = [Math]::Min(4, $MaxBreedingSteps)
    # Prefer using the pin as the donor of a required passive that cannot roll randomly.
    $donorSkills = $required | Where-Object { -not $_.RandomInheritanceAllowed -and $_.InternalName -in $pinnedParent.PassiveSkills.InternalName -and $_ -notin $surgeryPassives }
    foreach ($skill in $donorSkills) {
        $donorRoster = @($roster | Where-Object { [Object]::ReferenceEquals($_, $pinnedParent) -or $skill.InternalName -notin $_.PassiveSkills.InternalName })
        if ($donorRoster.Count -lt $roster.Count) {
            $candidate = Find-Route $donorRoster $shortSearch $Token $WildLimit
            if ($candidate) { return $candidate }
        }
        if ($Token.IsCancellationRequested) { return }
    }
    $candidate = Find-Route $roster $shortSearch $Token $WildLimit
    if ($candidate) { return $candidate }
    if ($surgeryPassives.Count -gt 0 -and $targetPal.Pal.Id -ne $pinnedParent.Pal.Id) {
        # Direct surgery on an owned target can crowd out breeding candidates before pin filtering.
        $breedingRoster = @($roster | Where-Object { $_.Pal.Id -ne $targetPal.Pal.Id })
        if ($breedingRoster.Count -lt $roster.Count) {
            $candidate = Find-Route $breedingRoster $shortSearch $Token $WildLimit
            if ($candidate) { return $candidate }
        }
    }
    # When using owned Pals only, every first-generation pair in this pool needs the pin.
    $firstPairRoster = @($roster | Where-Object { [Object]::ReferenceEquals($_, $pinnedParent) -or $_.Gender -ne $pinnedParent.Gender })
    if ($firstPairRoster.Count -lt $roster.Count) {
        $candidate = Find-Route $firstPairRoster $MaxBreedingSteps $Token $WildLimit
        if ($candidate) { return $candidate }
    }
    if ($shortSearch -lt $MaxBreedingSteps) { Find-Route $roster $MaxBreedingSteps $Token $WildLimit }
}

function Find-PairMate($Gender, [int]$WildLimit, [int]$SurgeryBudget, [Threading.CancellationToken]$Token) {
    # The first branch already satisfies the pin. Only the remaining budget is available here.
    $pinnedParent = $null
    $targetPal.RequiredGender = $Gender
    Find-Plan $WildLimit $Token
}

function Find-BreedingPair([int]$WildLimit, [Threading.CancellationToken]$Token) {
    foreach ($firstGender in 'MALE', 'FEMALE') {
        if ($Token.IsCancellationRequested) { return }
        $targetPal.RequiredGender = $firstGender
        $first = Find-Plan $WildLimit $Token
        if (-not $first -or $first.NumTotalWildPals -gt $WildLimit) { continue }

        $otherGender = if ($firstGender -eq 'MALE') { 'FEMALE' } else { 'MALE' }
        $mate = Find-PairMate $otherGender ($WildLimit - $first.NumTotalWildPals) ($surgeryBudget - $first.TotalCost) $Token
        if ($mate -and ($first.NumTotalWildPals + $mate.NumTotalWildPals) -le $WildLimit) {
            @($first, $mate) | Sort-Object Gender
            return
        }
    }
}

$deadline = [Threading.CancellationTokenSource]::new()
if ($BreedingPair -or $pinnedParent -or $MaxMissingPals -gt 0) { $deadline.CancelAfter([TimeSpan]::FromSeconds(255)) }
$searchedMissingPals = $false
$search = if ($BreedingPair) { 'Find-BreedingPair' } else { 'Find-Plan' }
try {
    $best = @(& $search 0 $deadline.Token)
    if (-not $best -and $MaxMissingPals -gt 0 -and -not $deadline.IsCancellationRequested) {
        $searchedMissingPals = $true
        $best = @(& $search $MaxMissingPals $deadline.Token)
    }
    $searchTimedOut = $deadline.IsCancellationRequested
} finally { $deadline.Dispose() }

function Convert-Route($Reference) {
    $node = @{
        species = Get-PalDisplayName $Reference.Pal
        key = $Reference.Pal.InternalName
        number = Format-PalNumber $Reference.Pal.Id
        gender = [string]$Reference.Gender
        passives = @($Reference.ActualPassives | ForEach-Object Name | Where-Object { $_ -ne '(Random)' })
        randomPassive = '(Random)' -in @($Reference.ActualPassives | ForEach-Object Name)
        type = 'owned'
        children = @()
    }
    if ($Reference -is [PalCalc.Solver.PalReference.BredPalReference]) {
        $node.type = 'breed'
        $node.eggs = $Reference.AvgRequiredBreedings
        $node.children = @((Convert-Route $Reference.Parent1), (Convert-Route $Reference.Parent2))
    } elseif ($Reference -is [PalCalc.Solver.PalReference.SurgeryTablePalReference]) {
        $node.type = 'surgery'
        $node.operations = @($Reference.Operations | ForEach-Object {
            @{
                add = $_.AddedPassive.Name
                remove = if ($_ -is [PalCalc.Solver.PalReference.ReplacePassiveSurgeryOperation]) { $_.RemovedPassive.Name }
                gold = $_.GoldCost
                item = Get-SurgeryRequirement $_.AddedPassive
            }
        })
        $node.children = @((Convert-Route $Reference.Input))
    } elseif ($Reference -is [PalCalc.Solver.PalReference.WildPalReference]) {
        $node.type = 'missing'
        $node.minWildLevel = $Reference.Pal.MinWildLevel
        $node.maxWildLevel = $Reference.Pal.MaxWildLevel
        $node.captures = $Reference.CapturesRequiredForGender
    } elseif ($Reference -is [PalCalc.Solver.PalReference.CompositeOwnedPalReference]) {
        $node.type = 'choice'
        $node.children = @((Convert-Route $Reference.Male), (Convert-Route $Reference.Female))
    } elseif ($Reference -is [PalCalc.Solver.PalReference.OwnedPalReference]) {
        $instance = $Reference.UnderlyingInstance
        $node.id = Get-ParentId $instance
        $node.nickname = $instance.NickName
        $node.level = $instance.Level
        $node.owner = $playerNames[[string]$instance.OwnerPlayerId]
        $node.location = $instance.Location.ToString()
        if ($instance.Location.Type -eq 'Base') {
            $node.container = $instance.Location.ContainerId
            $node.guild = $guildBaseContainers[[string]$node.container]
            $node.sharedBase = $node.guild -and -not $owners.ContainsKey([string]$instance.OwnerPlayerId)
        }
    }
    $node
}

$totalEggs = if ($best) { [int](($best | Measure-Object NumTotalEggs -Sum).Sum) }
$totalSteps = if ($best) { [int](($best | Measure-Object NumTotalBreedingSteps -Sum).Sum) }
$totalGold = if ($best) { [int](($best | Measure-Object TotalCost -Sum).Sum) }
if ($Json) {
    $passiveCounts = [ordered]@{}
    $unselectedPassiveOwners = [ordered]@{}
    $otherPlayers = @{}
    foreach ($id in $playerNames.Keys) {
        if (-not $owners.ContainsKey($id)) { $otherPlayers[$id] = $playerNames[$id] }
    }
    foreach ($skill in $required) {
        $passiveCounts[$skill.Name] = @($roster | Where-Object { $skill.InternalName -in $_.PassiveSkills.InternalName }).Count
        if ($passiveCounts[$skill.Name] -eq 0) {
            $otherOwnerIds = @($characters.Pals | Where-Object {
                -not $_.IsOnExpedition -and $otherPlayers.ContainsKey([string]$_.OwnerPlayerId) -and
                $skill.InternalName -in $_.PassiveSkills.InternalName
            } | ForEach-Object { [string]$_.OwnerPlayerId } | Sort-Object -Unique)
            $unselectedPassiveOwners[$skill.Name] = @($otherOwnerIds | ForEach-Object { @{ id = $_; name = $otherPlayers[$_] } })
        }
    }
    $route = if ($best -and $BreedingPair) {
        @{ type = 'pair'; children = @($best | ForEach-Object { Convert-Route $_ }) }
    } elseif ($best) { Convert-Route $best[0] }
    $routeNodes = [Collections.Generic.List[hashtable]]::new()
    if ($route) { $routeNodes.Add($route) }
    for ($index = 0; $index -lt $routeNodes.Count; $index++) {
        foreach ($child in $routeNodes[$index].children) { $routeNodes.Add($child) }
    }
    $operations = @($routeNodes | Where-Object type -eq 'surgery' | ForEach-Object operations)
    $missingPals = @($routeNodes | Where-Object type -eq 'missing')
    @{
        player = $ownerNames
        rosterSize = $roster.Count
        sharedBasePalCount = @($roster | Where-Object { -not $owners.ContainsKey([string]$_.OwnerPlayerId) }).Count
        target = Get-PalDisplayName $targetPal.Pal
        targetKey = $targetPal.Pal.InternalName
        pinnedParent = if ($pinnedParent) { Get-OwnedParent $pinnedParent }
        pinSearchTimedOut = $searchTimedOut -and [bool]$pinnedParent
        searchTimedOut = $searchTimedOut
        searchedMissingPals = $searchedMissingPals
        maxMissingPals = $MaxMissingPals
        missingPals = $missingPals
        surgery = if ($AllowSurgery) {
            @{
                goldBudget = $surgeryBudget
                gold = $totalGold
                operations = $operations.Count
                consumables = @($operations | Where-Object { $_.item.consumable } | Group-Object { $_.item.name } | ForEach-Object { @{ name = $_.Name; count = $_.Count } })
                unlocks = @($operations | Where-Object { $_.item -and -not $_.item.consumable } | ForEach-Object { $_.item.name } | Sort-Object -Unique)
            }
        }
        passives = @($required | ForEach-Object Name)
        ownedPassiveCounts = $passiveCounts
        unselectedPassiveOwners = $unselectedPassiveOwners
        maxSteps = $MaxBreedingSteps
        eggs = $totalEggs
        steps = $totalSteps
        route = $route
    } | ConvertTo-Json -Depth 60 -Compress
    return
}
if (-not $best) {
    Write-Output "No route found for $ownerNames within $MaxBreedingSteps breeding steps using $($roster.Count) available Pals."
    return
}

function Format-PalReference($Reference) {
    $passives = ($Reference.ActualPassives | ForEach-Object Name) -join ', '
    $gender = switch ([string]$Reference.Gender) {
        'WILDCARD' { 'either sex' }
        'OPPOSITE_WILDCARD' { 'opposite sex to paired parent' }
        default { ([string]$Reference.Gender).ToLowerInvariant() }
    }
    $label = "$($Reference.Pal.Name) [$gender]"
    if ($passives) { $label += " ($passives)" }
    if ($Reference -is [PalCalc.Solver.PalReference.OwnedPalReference]) {
        $instance = $Reference.UnderlyingInstance
        if ($instance.NickName) { $label += " '$($instance.NickName)'" }
        $label += " Lv. $($instance.Level), $($instance.Location)"
        if ($owners.Count -gt 1 -or -not $owners.ContainsKey([string]$instance.OwnerPlayerId)) { $label += " ($($playerNames[[string]$instance.OwnerPlayerId]))" }
        if ($instance.Location.Type -eq 'Base') { $label += " container $($instance.Location.ContainerId)" }
    }
    $label
}

function Show-Route($Reference, [int]$Depth = 0) {
    $indent = '  ' * $Depth
    if ($Reference -is [PalCalc.Solver.PalReference.BredPalReference]) {
        $label = Format-PalReference $Reference
        "$indent$label via breeding (~$($Reference.AvgRequiredBreedings) eggs for this step)"
        Show-Route $Reference.Parent1 ($Depth + 1)
        Show-Route $Reference.Parent2 ($Depth + 1)
    } elseif ($Reference -is [PalCalc.Solver.PalReference.SurgeryTablePalReference]) {
        "$indent$(Format-PalReference $Reference) via Pal Surgery"
        foreach ($operation in $Reference.Operations) {
            $change = if ($operation -is [PalCalc.Solver.PalReference.ReplacePassiveSurgeryOperation]) { "Replace $($operation.RemovedPassive.Name) with $($operation.AddedPassive.Name)" } else { "Add $($operation.AddedPassive.Name)" }
            $requirements = @("$($operation.GoldCost) gold")
            $item = Get-SurgeryRequirement $operation.AddedPassive
            if ($item) { $requirements += if ($item.consumable) { "Use $($item.name)" } else { "Requires $($item.name) unlock" } }
            "$indent  $change ($($requirements -join ', '))"
        }
        Show-Route $Reference.Input ($Depth + 1)
    } elseif ($Reference -is [PalCalc.Solver.PalReference.CompositeOwnedPalReference]) {
        "$indent$(Format-PalReference $Reference) from either owned parent option"
        Show-Route $Reference.Male ($Depth + 1)
        Show-Route $Reference.Female ($Depth + 1)
    } elseif ($Reference -is [PalCalc.Solver.PalReference.WildPalReference]) {
        "$indent$(Format-PalReference $Reference) — catch this parent"
    } else {
        "$indent$(Format-PalReference $Reference)"
    }
}

"$ownerNames | $($roster.Count) available Pals | ~$totalEggs eggs | $totalSteps breeding steps"
foreach ($member in $best) { Show-Route $member }
