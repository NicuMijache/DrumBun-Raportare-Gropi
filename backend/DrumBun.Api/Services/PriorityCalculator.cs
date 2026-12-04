namespace DrumBun.Api.Services;

/// <summary>
/// Prioritatea unui raport pentru moderator (0–100), aceeași formulă ca frontend/src/lib/priority.ts:
///
///   prioritate = 50 × încrederea detectorului + 50 × min(confirmări, 20) / 20
///
/// Se calculează la fiecare cerere, nu se salvează: confirmările se schimbă des.
/// E o funcție pură (fără dependențe), deci o clasă statică e suficientă.
/// </summary>
public static class PriorityCalculator
{
    /// <summary>De la câte confirmări încolo nu mai crește prioritatea.</summary>
    public const int MaxConfirmations = 20;
    public const double ConfidenceWeight = 50;
    public const double ConfirmationsWeight = 50;

    /// <summary>Prioritatea (număr întreg 0–100). Fără scor de la detector, încrederea contează 0.</summary>
    public static int Calculate(double? confidence, int confirmations)
    {
        var c = Math.Clamp(confidence ?? 0, 0, 1);
        var people = (double)Math.Clamp(confirmations, 0, MaxConfirmations) / MaxConfirmations;
        // Math.Round din C# rotunjește implicit „la par” (2,5 → 2); JavaScript rotunjește 0,5 în sus.
        // AwayFromZero dă același rezultat ca Math.round din frontend (valorile sunt mereu pozitive).
        return (int)Math.Round(ConfidenceWeight * c + ConfirmationsWeight * people, MidpointRounding.AwayFromZero);
    }
}
