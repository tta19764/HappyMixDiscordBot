using System.Text.RegularExpressions;
using HappyMix.Application.Abstractions.Barotrauma;
using HappyMix.Application.Abstractions.Coins;
using HappyMix.Application.Abstractions.Guilds;
using HappyMix.Application.Abstractions.News;
using HappyMix.Application.Abstractions.Roles;
using HappyMix.Application.Barotrauma;

namespace HappyMix.Application.Roles;

/// <summary>What a role is for, as far as HappyMix can tell.</summary>
public enum RoleKind { Everyone, App, Booster, Group, News, Job, Personal, Separator, Staff, Shop, Alerts, Access, Common, Display }

/// <summary>A part of HappyMix that needs the role, so it can't be deleted here.</summary>
public enum RoleUseKind { Group, News, Shop, Organizers, MatchPing, Job }

/// <param name="Name">The group, the game or the job in Barotrauma; null for the others.</param>
public sealed record RoleUse(RoleUseKind Kind, string? Name);

/// <summary>A role as profiles show it.</summary>
/// <param name="Look">One of <see cref="RoleLooks"/>, or null.</param>
public sealed record RoleBadge(ulong Id, string Name, string? Color, bool Administrator, string? Look);

/// <summary>Why an administrator can't change a role here.</summary>
public enum RoleBlock { NoRight, App, AboveBot, AboveYou }

/// <summary>A server's roles together with what HappyMix knows about them.</summary>
public sealed partial class RoleBook
{
    /// <summary>A role held by nearly everybody says nothing about a person.</summary>
    private const double CommonShare = 0.9;
    private const int CommonFrom = 5;

    private readonly Dictionary<ulong, GuildRole> roles;
    private readonly Dictionary<ulong, RoleHolder> members;
    private readonly ILookup<ulong, RoleHolder> holders;
    private readonly HashSet<(ulong User, ulong Role)> rented;
    private readonly GuildRole? botTop;

    public RoleBook(RoleCensus census, RoleNotes notes, ILookup<ulong, RoleUse> uses, IEnumerable<(ulong User, ulong Role)>? rentals = null)
    {
        (Census, Notes, Uses) = (census, notes, uses);
        roles = census.Roles.ToDictionary(role => role.Id);
        members = census.Members.ToDictionary(member => member.Id);
        holders = census.Members.SelectMany(member => member.Roles.Select(role => (role, member))).ToLookup(pair => pair.role, pair => pair.member);
        rented = [.. rentals ?? []];
        Everyone = roles.GetValueOrDefault(census.GuildId)?.Rights ?? 0;
        People = census.Members.Where(member => !member.IsBot).ToArray();
        botTop = Top(census.BotId);
        BotRights = RightsOf(census.BotId);
        Made = notes.Personal.Values.Concat(notes.Copies.Keys).Distinct().Select(Role).OfType<GuildRole>().ToArray();
    }

    public RoleCensus Census { get; }
    public RoleNotes Notes { get; }
    public ILookup<ulong, RoleUse> Uses { get; }
    public IReadOnlyList<RoleHolder> People { get; }

    /// <summary>Roles HappyMix made to give members exactly their rights.</summary>
    public IReadOnlyList<GuildRole> Made { get; }

    /// <summary>The role a copy stands for; null for other roles.</summary>
    public GuildRole? Original(ulong copyId) => Notes.Copies.TryGetValue(copyId, out ulong original) ? Role(original) : null;

    /// <summary>A role that only decorates: paid for, with coins or by boosting, or without any rights of its own.</summary>
    public bool Label(GuildRole role) => Kind(role) is RoleKind.Shop || Kind(role) is RoleKind.Display or RoleKind.Booster && Extra(role) == 0;

    /// <summary>Only labels are dressed up, so that they stand out from roles that mean something.</summary>
    public string? Look(GuildRole role) => Uses[role.Id].FirstOrDefault(use => use.Kind == RoleUseKind.Job) is { } job ? RoleLooks.Job + job.Name : !Label(role) ? null : Notes.Looks.GetValueOrDefault(role.Id) is { } chosen ? chosen == RoleLooks.None ? null : chosen
        : Kind(role) == RoleKind.Display ? RoleLooks.Label : RoleLooks.Paid;

    /// <summary>The rights of the set the role follows; null when it follows none, or the set is gone.</summary>
    public ulong? SetRights(ulong roleId) => Notes.Sets.GetValueOrDefault(roleId) is { } set ? RolePresets.Rights(set, Notes.Presets) : null;

    /// <summary>What the role gives, compared with its set: rights everybody has make no difference.</summary>
    public bool Strays(GuildRole role) => SetRights(role.Id) is { } rights && (rights & ~Everyone) != Extra(role);

    /// <summary>Rights that everybody has.</summary>
    public ulong Everyone { get; }

    /// <summary>What HappyMix itself may do; it can't give more than that.</summary>
    public ulong BotRights { get; }

    public GuildRole? Role(ulong id) => roles.GetValueOrDefault(id);

    public RoleHolder? Member(ulong id) => members.GetValueOrDefault(id);

    /// <summary>The people with the role, without bots.</summary>
    public IReadOnlyList<RoleHolder> Holders(ulong roleId) => holders[roleId].Where(member => !member.IsBot).ToArray();

    public bool HasHolders(ulong roleId) => holders[roleId].Any();

    public bool Rented(ulong userId, ulong roleId) => rented.Contains((userId, roleId));

    /// <summary>What the role adds to the rights everybody has.</summary>
    public ulong Extra(GuildRole role) => role.Id == Census.GuildId ? 0 : role.Rights & ServerRights.Known & ~Everyone;

    public ulong RightsOf(ulong userId) => userId == Census.OwnerId ? ulong.MaxValue
        : ServerRights.Effective((members.GetValueOrDefault(userId)?.Roles ?? []).Aggregate(Everyone, (sum, id) => sum | (roles.GetValueOrDefault(id)?.Rights ?? 0)));

    public RoleKind Kind(GuildRole role)
    {
        if (role.Id == Census.GuildId)
            return RoleKind.Everyone;
        if (role.Origin != RoleOrigin.Server)
            return role.Origin == RoleOrigin.Booster ? RoleKind.Booster : RoleKind.App;
        var uses = Uses[role.Id].Select(use => use.Kind).ToHashSet();
        if (uses.Contains(RoleUseKind.Group))
            return RoleKind.Group;
        // One left over from news that nobody posts any more is still a news role.
        if (uses.Contains(RoleUseKind.News) || role.Name.StartsWith(NewsPrefix, StringComparison.Ordinal))
            return RoleKind.News;
        if (uses.Contains(RoleUseKind.Job))
            return RoleKind.Job;
        if (Made.Contains(role))
            return RoleKind.Personal;
        if (IsSeparator(role.Name))
            return RoleKind.Separator;
        if (uses.Contains(RoleUseKind.Shop))
            return RoleKind.Shop;
        if ((Extra(role) & ServerRights.Strong & ~Mention) != 0)
            return RoleKind.Staff;
        if (uses.Contains(RoleUseKind.MatchPing) || AlertName().IsMatch(role.Name))
            return RoleKind.Alerts;
        if (People.Count >= CommonFrom && Holders(role.Id).Count >= People.Count * CommonShare)
            return RoleKind.Common;
        return role is { Channels: > 0, Color: null, Hoisted: false } ? RoleKind.Access : RoleKind.Display;
    }

    /// <summary>What the names of the roles that HappyMix makes for game news start with.</summary>
    public const string NewsPrefix = "News · ";

    /// <summary>Whether the shop may offer it: roles that come with a group or news, or only call or divide people, decorate nobody.</summary>
    public static bool Sells(RoleKind kind) => kind is not (RoleKind.Group or RoleKind.News or RoleKind.Job or RoleKind.Alerts or RoleKind.Separator or RoleKind.Personal);

    /// <summary>Whether profiles show it when nobody decided otherwise.</summary>
    public static bool Tells(RoleKind kind) => kind is RoleKind.Booster or RoleKind.Staff or RoleKind.Shop or RoleKind.Job or RoleKind.Display;

    public bool Shown(GuildRole role) => role.Id != Census.GuildId && (Notes.Shown.TryGetValue(role.Id, out bool chosen) ? chosen
        : Original(role.Id) is { } original ? Shown(original) : Tells(Kind(role)));

    /// <summary>
    /// The roles worth showing next to someone's name: the administrators', then labels and paid ones, then the others, each highest first.
    /// Two with the same name count once. A copy shows as the role it stands for.
    /// </summary>
    public IReadOnlyList<RoleBadge> Badges(ulong userId) => members.GetValueOrDefault(userId) is not { } member ? []
        : Census.Roles.Where(role => member.Roles.Contains(role.Id) && Shown(role)).Select(role => (role, face: Original(role.Id) ?? role)).DistinctBy(item => NameKey(item.face.Name))
            .OrderBy(item => IsAdministrator(item.role) ? 0 : Label(item.role) ? 1 : 2)
            .Select(item => new RoleBadge(item.role.Id, item.face.Name, item.face.Color, IsAdministrator(item.role), Look(item.face))).ToArray();

    public static bool IsAdministrator(GuildRole role) => (role.Rights & ServerRights.Administrator) != 0;

    /// <summary>
    /// The role a label goes right below to stand under the administrators in Discord: the lowest of theirs, HappyMix's own and,
    /// unless it is the owner who moves it, the highest one of whoever does. Null when it stands there already or higher.
    /// </summary>
    public GuildRole? Above(GuildRole label, ulong adminId)
    {
        var own = adminId == Census.OwnerId ? null : Top(adminId);
        var upper = Census.Roles.Where(role => role.Origin == RoleOrigin.Server && IsAdministrator(role)).Append(botTop).Append(own).OfType<GuildRole>().MinBy(role => role.Position);
        return upper is not null && Census.Roles.Any(role => role.Position < upper.Position && role.Position > label.Position && !Label(role)) ? upper : null;
    }

    /// <summary>Discord lets one change only roles below one's own highest, and HappyMix must not get around that for anybody.</summary>
    public RoleBlock? Block(GuildRole role, ulong adminId)
    {
        if ((BotRights & ServerRights.ManageRoles) == 0)
            return RoleBlock.NoRight;
        if (role.Origin != RoleOrigin.Server)
            return RoleBlock.App;
        if (role.Position >= (botTop?.Position ?? 0) && role.Id != Census.GuildId)
            return RoleBlock.AboveBot;
        return adminId != Census.OwnerId && role.Id != Census.GuildId && role.Position >= (Top(adminId)?.Position ?? 0) ? RoleBlock.AboveYou : null;
    }

    /// <summary>
    /// Why the role can't be put elsewhere in the list; null when it can. An app's role can be moved like any other. Everything locked stands above
    /// everything that isn't.
    /// </summary>
    public RoleLock? Lock(GuildRole role, ulong adminId)
    {
        if ((BotRights & ServerRights.ManageRoles) == 0)
            return RoleLock.NoRight;
        if (role.Position >= (botTop?.Position ?? 0))
            return role == botTop ? RoleLock.BotRole : RoleLock.AboveBot;
        return adminId != Census.OwnerId && role.Position >= (Top(adminId)?.Position ?? 0) ? RoleLock.AboveYou : null;
    }

    /// <summary>Giving and taking also leaves alone roles that follow something else: a group's members have the group's role, players of a job the job's.</summary>
    public bool CanGive(GuildRole role, ulong adminId) => role.Id != Census.GuildId && Block(role, adminId) is null && Kind(role) is not (RoleKind.Group or RoleKind.Job);

    internal static string NameKey(string name) => string.Concat(name.Where(char.IsLetterOrDigit).Select(char.ToLowerInvariant)) is { Length: > 0 } key ? key : name.Trim();

    internal const ulong Mention = 1UL << 17;

    private GuildRole? Top(ulong userId) => members.GetValueOrDefault(userId)?.Roles.Select(Role).OfType<GuildRole>().MaxBy(role => role.Position);

    /// <summary>Lines like "───" or "── Games ──" that only divide the list in Discord.</summary>
    private static bool IsSeparator(string name) => Line().IsMatch(name);

    [GeneratedRegex(@"^\s*([-–—_=~•·|.*─━═▬⎯]\s*){2,}(.*([-–—_=~•·|.*─━═▬⎯]\s*){2,})?$")]
    private static partial Regex Line();

    [GeneratedRegex(@"\b(news|alerts?|pings?|notif\w*|announce\w*|updates?|reminders?|новин\w*|новост\w*|сповіщ\w*|оповещ\w*|уведомл\w*|пінг\w*|пинг\w*|анонс\w*|нагадув\w*|напомин\w*)\b",
        RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex AlertName();
}

/// <summary>Puts a server's <see cref="RoleBook"/> together.</summary>
internal sealed class RoleBooks(IServerRoles discord, IRoleStore store, IGuildGroupStore groups, IGameNewsStore news, ICoinStore coins, IGuildSettingsStore settings,
    ICrewStore crew)
{
    public async Task<RoleBook?> OpenAsync(ulong guildId, bool fresh, CancellationToken cancellationToken)
    {
        if (await discord.ReadAsync(guildId, fresh, cancellationToken) is not { } census)
            return null;
        var esports = (await settings.GetAsync(guildId, cancellationToken))?.Preferences;
        string guild = guildId.ToString(System.Globalization.CultureInfo.InvariantCulture);
        var uses = new List<(ulong Role, RoleUse Use)>();
        uses.AddRange((await groups.ListAsync(guildId)).Where(group => group.RoleId is not null).Select(group => (group.RoleId!.Value, new RoleUse(RoleUseKind.Group, group.Name))));
        foreach (var item in (await news.ListAsync(cancellationToken)).Where(item => item.GuildId == guild))
            if (ulong.TryParse(item.RoleId, System.Globalization.NumberStyles.None, System.Globalization.CultureInfo.InvariantCulture, out ulong role))
                uses.Add((role, new RoleUse(RoleUseKind.News, item.Name)));
        uses.AddRange((await coins.ShopAsync(guildId, cancellationToken)).Select(item => (item.RoleId, new RoleUse(RoleUseKind.Shop, null))));
        uses.AddRange((esports?.OrganizerRoleIds ?? []).Select(id => (id, new RoleUse(RoleUseKind.Organizers, null))));
        uses.AddRange(new[] { esports?.CounterStrikePingRoleId, esports?.Dota2PingRoleId }.OfType<ulong>().Distinct().Select(id => (id, new RoleUse(RoleUseKind.MatchPing, null))));
        uses.AddRange((await crew.RolesAsync(guildId, cancellationToken)).Select(role => (role.RoleId, new RoleUse(RoleUseKind.Job, CrewRules.Key(role.Job)))));
        var rentals = (await coins.RentalsAsync(guildId, true, cancellationToken)).Select(rental => (rental.UserId, rental.RoleId));
        return new RoleBook(census, await store.GetAsync(guildId, cancellationToken), uses.ToLookup(item => item.Role, item => item.Use), rentals);
    }
}
