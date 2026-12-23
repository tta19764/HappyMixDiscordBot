namespace HappyMix.Application.Calendar;

public enum CelebrationKind { Ukrainian, International, Own }

/// <summary>A celebration HappyMix knows. Its name and explanation are the texts App_Day_{Key} and App_DayAbout_{Key}.</summary>
/// <param name="On">Its date in a year.</param>
public sealed record KnownCelebration(string Key, CelebrationKind Kind, Func<int, DateOnly> On);

/// <summary>
/// Ukrainian and international celebrations. Dates were checked in December 2026 against article 73 of the Labour Code (as listed for
/// 2027), the Ukrainian Wikipedia's pages on the holidays, and Wikipedia's lists of United Nations and multinational observances.
/// </summary>
public static class CelebrationCatalog
{
    public static readonly IReadOnlyList<KnownCelebration> All =
    [
        Ukrainian("NewYear", 1, 1), Ukrainian("Unity", 1, 22), Ukrainian("Kruty", 1, 29), Ukrainian("HeavenlyHundred", 2, 20), Ukrainian("Volunteer", 3, 14),
        new("Easter", CelebrationKind.Ukrainian, Easter), Ukrainian("Labour", 5, 1), Ukrainian("Remembrance", 5, 8), Ukrainian("Europe", 5, 9),
        new("Mothers", CelebrationKind.Ukrainian, year => Nth(year, 5, DayOfWeek.Sunday, 2)),
        new("Vyshyvanka", CelebrationKind.Ukrainian, year => Nth(year, 5, DayOfWeek.Thursday, 3)),
        Ukrainian("CrimeanTatars", 5, 18), new("Trinity", CelebrationKind.Ukrainian, year => Easter(year).AddDays(49)),
        new("Fathers", CelebrationKind.Ukrainian, year => Nth(year, 6, DayOfWeek.Sunday, 3)),
        Ukrainian("Constitution", 6, 28), Ukrainian("Statehood", 7, 15), Ukrainian("Flag", 8, 23), Ukrainian("Independence", 8, 24), Ukrainian("FallenDefenders", 8, 29),
        Ukrainian("Knowledge", 9, 1), Ukrainian("Defenders", 10, 1), Ukrainian("Language", 10, 27), Ukrainian("Dignity", 11, 21),
        new("Holodomor", CelebrationKind.Ukrainian, year => Nth(year, 11, DayOfWeek.Saturday, 4)),
        Ukrainian("Nicholas", 12, 6), Ukrainian("ArmedForces", 12, 6), Ukrainian("Christmas", 12, 25),

        World("WomenInScience", 2, 11), World("Radio", 2, 13), World("Valentine", 2, 14), World("MotherLanguage", 2, 21), World("Women", 3, 8), World("Mathematics", 3, 14),
        World("Happiness", 3, 20), World("Poetry", 3, 21), World("AprilFools", 4, 1), World("Health", 4, 7), World("SpaceFlight", 4, 12), World("Earth", 4, 22),
        World("Book", 4, 23), World("PressFreedom", 5, 3), World("StarWars", 5, 4), World("Families", 5, 15), World("Children", 6, 1), World("Environment", 6, 5),
        World("Refugees", 6, 20), World("Emoji", 7, 17), World("Chess", 7, 20), World("Friendship", 7, 30), World("Cats", 8, 8), World("Youth", 8, 12), World("Literacy", 9, 8),
        new("Programmers", CelebrationKind.International, year => new DateOnly(year, 1, 1).AddDays(255)),
        World("Peace", 9, 21), World("OlderPersons", 10, 1), World("Animals", 10, 4), World("Teachers", 10, 5), World("MentalHealth", 10, 10), World("UnitedNations", 10, 24),
        World("Halloween", 10, 31), World("Kindness", 11, 13), World("Men", 11, 19), World("WorldChildren", 11, 20), World("Disabilities", 12, 3), World("HumanRights", 12, 10)
    ];

    private static KnownCelebration Ukrainian(string key, int month, int day) => new(key, CelebrationKind.Ukrainian, year => new DateOnly(year, month, day));

    private static KnownCelebration World(string key, int month, int day) => new(key, CelebrationKind.International, year => new DateOnly(year, month, day));

    /// <summary>The second Sunday of May and the like.</summary>
    private static DateOnly Nth(int year, int month, DayOfWeek weekday, int number)
    {
        var first = new DateOnly(year, month, 1);
        return first.AddDays(((int)weekday - (int)first.DayOfWeek + 7) % 7 + (number - 1) * 7);
    }

    /// <summary>Easter as Ukrainian churches keep it: by the Julian calendar (Meeus), 13 days behind ours until 2099.</summary>
    public static DateOnly Easter(int year)
    {
        int moon = (19 * (year % 19) + 15) % 30, weekday = (2 * (year % 4) + 4 * (year % 7) - moon + 34) % 7, sum = moon + weekday + 114;
        return new DateOnly(year, sum / 31, sum % 31 + 1).AddDays(13);
    }
}
