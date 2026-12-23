namespace HappyMix.Application.Roles;

/// <summary>How labels and paid roles are dressed on the dashboard, named by App_RoleLook_* texts and role-look-* classes. Discord doesn't show them.</summary>
public static class RoleLooks
{
    /// <summary>Chosen by an administrator to have none.</summary>
    public const string None = "none";

    /// <summary>What a role has until somebody chooses.</summary>
    public const string Label = "shine", Paid = "orbit";

    public static readonly IReadOnlyList<string> All = [Label, Paid, "pulse", "flow", "stars", "gold", "spectrum"];
}
