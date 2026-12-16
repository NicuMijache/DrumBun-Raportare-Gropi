using DrumBun.Api.Domain;

namespace DrumBun.Api.Data;

/// <summary>
/// Cele 30 de gropi demo din Craiova, IDENTICE cu cele din frontend/src/api/mock/data.ts: același
/// generator pseudo-aleator (mulberry32) cu același seed, apelat în aceeași ordine. Așa, aplicația arată
/// la fel pe mock și pe backend-ul real. Un test compară rezultatul cu un instantaneu generat din data.ts.
/// </summary>
public static class DemoReports
{
    /// <summary>Datele unui raport demo, înainte să devină entitate (fără autor și confirmări).</summary>
    public sealed record Spec(
        int Index, double Lat, double Lng, ReportStatus Status, double Confidence, string? Description,
        string PhotoUrl, Address Address, IReadOnlyList<(ReportStatus Status, DateTime At)> History);

    private const double Day = 86_400_000;  // milisecunde, ca în data.ts
    private const double Hour = 3_600_000;

    /// <summary>„Acum”-ul fix al demo-ului (NOW din data.ts), în milisecunde de la 1.1.1970, ca în JavaScript.</summary>
    private static readonly double DemoNow =
        (new DateTime(2026, 11, 18, 12, 0, 0, DateTimeKind.Utc) - DateTime.UnixEpoch).TotalMilliseconds;

    private static readonly string?[] Descriptions =
    [
        "Groapă adâncă pe banda din dreapta, lângă stația de autobuz.",
        "Asfalt surpat pe o porțiune de aproximativ un metru.",
        "Mai multe gropi una după alta, greu de ocolit.",
        "Groapă plină cu apă după ploaie, nu se vede adâncimea.",
        "Capac de canal scufundat, cu asfalt rupt în jur.",
        "Fisuri mari care s-au transformat în groapă.",
        null,
        null,
    ];

    // Ordinea normală prin care trece un raport aprobat.
    private static readonly ReportStatus[] Flow =
        [ReportStatus.Pending, ReportStatus.Verified, ReportStatus.InRepair, ReportStatus.Repaired];

    private static readonly (ReportStatus Status, double Weight)[] Weights =
    [
        (ReportStatus.Pending, 0.25),
        (ReportStatus.Verified, 0.3),
        (ReportStatus.InRepair, 0.2),
        (ReportStatus.Repaired, 0.18),
        (ReportStatus.Rejected, 0.07),
    ];

    // Adresele reale ale celor 30 de puncte (aflate o dată prin Nominatim), în aceeași ordine ca în data.ts.
    private static readonly (string? Street, string Area)[] Addresses =
    [
        ("Strada Brestei", "Brestei, Craiova"),
        ("Strada Țărăncuței", "Fața Luncii, Craiova"),
        ("Strada Dobrogea", "Catargiu, Craiova"),
        (null, "Catargiu, Craiova"),
        ("Strada Vișeu", "Catargiu, Craiova"),
        ("Strada Filantropiei 1", "Centru, Craiova"),
        ("Strada George Enescu", "George Enescu, Craiova"),
        ("Strada General Constantin Argetoianu 24A", "Brazda lui Novac, Craiova"),
        ("Strada Fața Luncii", "Fața Luncii, Craiova"),
        ("Aleea Voinicului", "Ungureni, Craiova"),
        ("Aleea 1 Depoului", "Brazda lui Novac, Craiova"),
        ("Aleea 1 Teilor", "Bariera Vâlcii, Craiova"),
        ("Strada Dorobanților", "Nisipuri Dorobănția, Craiova"),
        (null, "Bariera Vâlcii, Craiova"),
        ("Strada Toporași 45", "Severinului, Craiova"),
        ("Bulevardul Ilie Balaci", "Fața Luncii, Craiova"),
        ("Calea București 126", "Sărari, Craiova"),
        ("Strada Crângului", "Fața Luncii, Craiova"),
        ("Strada Aristizza Romanescu", "Craiovița Nouă, Craiova"),
        ("Bulevardul Ilie Balaci", "Fața Luncii, Craiova"),
        ("Strada Vasile Alecsandri 74", "Rovine, Craiova"),
        ("Strada Tabaci 1", "1 Mai, Craiova"),
        ("Aleea 1 Drumul Fabricii", "Fața Luncii, Craiova"),
        ("Strada General Dragalina 60A", "Siloz, Craiova"),
        ("Aleea 4 Teilor", "Bariera Vâlcii, Craiova"),
        ("Calea București", "Lăpuș - Argeș, Craiova"),
        ("Strada George Fotino 10", "Rovine, Craiova"),
        ("Strada Lăstăriș", "Fața Luncii, Craiova"),
        ("Strada Drumului Jiului 10", "Fața Luncii, Craiova"),
        ("Strada Alexandru Macedonski 51", "Ungureni, Craiova"),
    ];

    /// <summary>
    /// Cele 30 de rapoarte. Respinsele sunt recente (acum 3–21 h, față de <paramref name="now"/>), ca în
    /// mock: se șterg la 24 h după respingere, deci altfel n-ar mai exista. Restul: în 40 de zile până la 18.11.2026.
    /// </summary>
    public static IReadOnlyList<Spec> Generate(DateTime now, int count = 30)
    {
        var rand = Mulberry32(2026);
        // Date.now() din JavaScript: milisecunde întregi.
        var nowMs = Math.Floor((now - DateTime.UnixEpoch).TotalMilliseconds);
        var specs = new List<Spec>(count);
        for (var i = 0; i < count; i++)
        {
            // Ordinea apelurilor rand() trebuie să fie exact ca în data.ts, altfel se schimbă tot șirul.
            // Orele se calculează în milisecunde (cu zecimale) și se taie la milisecundă abia la final, ca în JavaScript.
            var status = PickStatus(rand());
            var created = status == ReportStatus.Rejected
                ? nowMs - (3 + rand() * 18) * Hour
                : DemoNow - rand() * 40 * Day;
            var history = HistoryFor(status, created, rand);
            var lat = 44.3 + rand() * 0.036;
            var lng = 23.77 + rand() * 0.06;
            var description = Descriptions[(int)Math.Floor(rand() * Descriptions.Length)];
            var confidence = ConfidenceFor(status, rand());

            specs.Add(new Spec(i, lat, lng, status, confidence, description, $"/mock/groapa-{i % 6 + 1}.jpg",
                new Address(Addresses[i].Street, Addresses[i].Area), history));
        }
        return specs;
    }

    /// <summary>
    /// Generatorul pseudo-aleator mulberry32 din data.ts, cu aceleași operații pe 32 de biți
    /// (Math.imul din JavaScript = înmulțirea pe uint care „dă peste cap”, unchecked).
    /// </summary>
    internal static Func<double> Mulberry32(uint seed) => () =>
    {
        unchecked
        {
            seed += 0x6D2B79F5;
            var t = (seed ^ (seed >> 15)) * (1u | seed);
            t = (t + (t ^ (t >> 7)) * (61u | t)) ^ t;
            return (t ^ (t >> 14)) / 4294967296.0;
        }
    };

    private static ReportStatus PickStatus(double r)
    {
        var acc = 0.0;
        foreach (var (status, weight) in Weights)
        {
            acc += weight;
            if (r < acc) return status;
        }
        return ReportStatus.Verified;
    }

    private static List<(ReportStatus, DateTime)> HistoryFor(ReportStatus status, double created, Func<double> rand)
    {
        if (status == ReportStatus.Rejected)
        {
            // Respins aproape imediat (decizia automată), la ora reală.
            return [(ReportStatus.Pending, ToDate(created)), (ReportStatus.Rejected, ToDate(created + rand() * Hour))];
        }

        var steps = Flow[..(Array.IndexOf(Flow, status) + 1)];
        var t = created;
        var history = new List<(ReportStatus, DateTime)>();
        for (var i = 0; i < steps.Length; i++)
        {
            if (i > 0) t += (0.2 + rand() * 4) * Day;
            history.Add((steps[i], ToDate(Math.Min(t, DemoNow))));
        }
        return history;
    }

    private static double ConfidenceFor(ReportStatus status, double r) => status switch
    {
        ReportStatus.Rejected => 0.02 + r * 0.17,
        ReportStatus.Pending => 0.2 + r * 0.54,
        _ => 0.75 + r * 0.24,
    };

    /// <summary>Ca new Date(ms) din JavaScript: milisecundele se taie (fără rotunjire), apoi devin oră UTC.</summary>
    private static DateTime ToDate(double milliseconds) =>
        DateTime.UnixEpoch.AddTicks((long)Math.Truncate(milliseconds) * TimeSpan.TicksPerMillisecond);
}
