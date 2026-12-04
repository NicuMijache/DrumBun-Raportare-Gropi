using DrumBun.Api.Domain;

namespace DrumBun.Api.Tests.Domain;

/// <summary>Regulile raportului: crearea, istoricul și trecerile de status permise (CONTEXT.md §4).</summary>
public sealed class ReportTests
{
    private static readonly DateTime Now = new(2026, 12, 2, 12, 0, 0, DateTimeKind.Utc);

    private static Report NewReport(ReportStatus initialStatus = ReportStatus.Pending, string? description = "Groapă.") =>
        Report.Create("autor-1", 44.32, 23.80, description, "/api/photos/test.jpg", 0.5, initialStatus,
            new Address("Strada Olteț 7", "Centru, Craiova"), Now);

    /// <summary>Un raport ajuns (pe drumul normal) în statusul dat.</summary>
    private static Report ReportIn(ReportStatus status)
    {
        switch (status)
        {
            case ReportStatus.Pending or ReportStatus.Verified or ReportStatus.Rejected:
                return NewReport(status);
            case ReportStatus.InRepair:
                var inRepair = NewReport(ReportStatus.Verified);
                inRepair.ChangeStatus(ReportStatus.InRepair, null, "moderator", Now);
                return inRepair;
            default:
                var repaired = ReportIn(ReportStatus.InRepair);
                repaired.ChangeStatus(ReportStatus.Repaired, null, "moderator", Now);
                return repaired;
        }
    }

    // ---- crearea ----

    [Fact]
    public void Create_Pending_HasOneHistoryEntry()
    {
        var report = NewReport(ReportStatus.Pending);

        Assert.Equal(ReportStatus.Pending, report.Status);
        var entry = Assert.Single(report.StatusHistory);
        Assert.Equal(ReportStatus.Pending, entry.Status);
        Assert.Equal(Now, entry.At);
        Assert.Null(entry.ChangedById);
    }

    [Theory]
    [InlineData(ReportStatus.Verified)]
    [InlineData(ReportStatus.Rejected)]
    public void Create_AutomaticDecision_AddsSecondEntryAtSameMoment(ReportStatus decision)
    {
        var report = NewReport(decision);

        Assert.Equal(decision, report.Status);
        Assert.Equal([ReportStatus.Pending, decision], report.StatusHistory.Select(h => h.Status));
        Assert.All(report.StatusHistory, h => Assert.Equal(Now, h.At));
    }

    [Fact]
    public void Create_KeepsCoordinatesAndAddress_AndTrimsDescription()
    {
        var report = NewReport(description: "  Groapă adâncă.  ");

        Assert.Equal(44.32, report.Lat);
        Assert.Equal(23.80, report.Lng);
        Assert.Equal(Report.Srid, report.Location.SRID);
        Assert.Equal(new Address("Strada Olteț 7", "Centru, Craiova"), report.Address);
        Assert.Equal("Groapă adâncă.", report.Description);
        Assert.Equal(Now, report.CreatedAt);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    public void Create_BlankDescription_IsNull(string? description) =>
        Assert.Null(NewReport(description: description).Description);

    [Fact]
    public void Create_DescriptionOf500Characters_IsAccepted_501_IsRejected()
    {
        Assert.NotNull(NewReport(description: new string('a', 500)).Description);

        var error = Assert.Throws<DomainException>(() => NewReport(description: new string('a', 501)));
        Assert.Equal("DescriptionTooLong", error.Code);
        Assert.Equal(400, error.StatusCode);
    }

    [Theory]
    [InlineData(91, 23.8)]
    [InlineData(-91, 23.8)]
    [InlineData(44.3, 181)]
    [InlineData(44.3, -181)]
    [InlineData(double.NaN, 23.8)]
    [InlineData(44.3, double.PositiveInfinity)]
    public void Create_InvalidCoordinates_AreRejected(double lat, double lng)
    {
        var error = Assert.Throws<DomainException>(() =>
            Report.Create("autor-1", lat, lng, null, "/api/photos/x.jpg", 0.5, ReportStatus.Pending, null, Now));
        Assert.Equal("InvalidCoordinates", error.Code);
        Assert.Equal(400, error.StatusCode);
    }

    [Fact]
    public void Create_WithoutAddress_AddressIsNull() =>
        Assert.Null(Report.Create("autor-1", 44.3, 23.8, null, "/api/photos/x.jpg", null, ReportStatus.Pending, null, Now).Address);

    [Fact]
    public void Create_LocalTime_IsRejected() =>
        Assert.Throws<ArgumentException>(() => Report.Create("autor-1", 44.3, 23.8, null, "/api/photos/x.jpg", 0.5,
            ReportStatus.Pending, null, new DateTime(2026, 12, 2, 12, 0, 0, DateTimeKind.Local)));

    [Theory]
    [InlineData(ReportStatus.InRepair)]
    [InlineData(ReportStatus.Repaired)]
    public void Create_CannotStartInRepairOrRepaired(ReportStatus status) =>
        Assert.Throws<ArgumentException>(() => NewReport(status));

    [Theory]
    [InlineData(-0.1)]
    [InlineData(1.1)]
    [InlineData(double.NaN)]
    public void Create_ConfidenceOutside0To1_IsRejected(double confidence) =>
        Assert.Throws<ArgumentOutOfRangeException>(() => Report.Create("autor-1", 44.3, 23.8, null,
            "/api/photos/x.jpg", confidence, ReportStatus.Pending, null, Now));

    // ---- schimbarea statusului ----

    /// <summary>Tabelul din CONTEXT.md §4, scris aici de mână (nu copiat din cod), ca testul să-l verifice cu adevărat.</summary>
    private static readonly HashSet<(ReportStatus From, ReportStatus To)> Allowed =
    [
        (ReportStatus.Pending, ReportStatus.Verified),
        (ReportStatus.Pending, ReportStatus.Rejected),
        (ReportStatus.Verified, ReportStatus.InRepair),
        (ReportStatus.Verified, ReportStatus.Rejected),
        (ReportStatus.InRepair, ReportStatus.Repaired),
        (ReportStatus.Rejected, ReportStatus.Verified),
    ];

    public static TheoryData<ReportStatus, ReportStatus> AllPairs()
    {
        var data = new TheoryData<ReportStatus, ReportStatus>();
        foreach (var from in Enum.GetValues<ReportStatus>())
            foreach (var to in Enum.GetValues<ReportStatus>())
                data.Add(from, to);
        return data;
    }

    [Theory]
    [MemberData(nameof(AllPairs))]
    public void ChangeStatus_AllowsExactlyTheTransitionsFromTheTable(ReportStatus from, ReportStatus to)
    {
        var report = ReportIn(from);
        var historyBefore = report.StatusHistory.Count;
        var later = Now.AddHours(1);

        if (Allowed.Contains((from, to)))
        {
            report.ChangeStatus(to, null, "moderator-1", later);

            Assert.Equal(to, report.Status);
            Assert.Equal(historyBefore + 1, report.StatusHistory.Count);
            Assert.Equal(to, report.StatusHistory[^1].Status);
            Assert.Equal(later, report.StatusHistory[^1].At);
        }
        else
        {
            var error = Assert.Throws<DomainException>(() => report.ChangeStatus(to, null, "moderator-1", later));

            Assert.Equal("InvalidTransition", error.Code);
            Assert.Equal(409, error.StatusCode);
            Assert.Equal(from, report.Status); // nimic nu s-a schimbat
            Assert.Equal(historyBefore, report.StatusHistory.Count);
        }
    }

    [Fact]
    public void ChangeStatus_SavesTrimmedNote_AndModerator()
    {
        var report = NewReport();

        report.ChangeStatus(ReportStatus.Verified, "  Verificată pe teren.  ", "moderator-1", Now.AddHours(1));

        var last = report.StatusHistory[^1];
        Assert.Equal("Verificată pe teren.", last.Note);
        Assert.Equal("moderator-1", last.ChangedById);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    public void ChangeStatus_BlankNote_IsNull(string? note)
    {
        var report = NewReport();

        report.ChangeStatus(ReportStatus.Verified, note, "moderator-1", Now);

        Assert.Null(report.StatusHistory[^1].Note);
    }

    [Fact]
    public void ChangeStatus_NoteOf300Characters_IsAccepted_301_IsRejected()
    {
        var accepted = NewReport();
        accepted.ChangeStatus(ReportStatus.Verified, new string('n', 300), "moderator-1", Now);
        Assert.Equal(300, accepted.StatusHistory[^1].Note!.Length);

        var rejected = NewReport();
        var error = Assert.Throws<DomainException>(() =>
            rejected.ChangeStatus(ReportStatus.Verified, new string('n', 301), "moderator-1", Now));
        Assert.Equal("NoteTooLong", error.Code);
        Assert.Equal(ReportStatus.Pending, rejected.Status);
    }

    // ---- vizibilitate ----

    [Theory]
    [InlineData(ReportStatus.Rejected, "autor-1", false, true)]   // autorul își vede respinsul
    [InlineData(ReportStatus.Rejected, "altcineva", true, true)]  // moderatorul îl vede
    [InlineData(ReportStatus.Rejected, "altcineva", false, false)] // ceilalți nu
    [InlineData(ReportStatus.Verified, "altcineva", false, true)]  // ce nu e respins vede oricine
    public void IsVisibleTo_HidesRejectedFromOthers(ReportStatus status, string userId, bool isModerator, bool visible) =>
        Assert.Equal(visible, NewReport(status).IsVisibleTo(userId, isModerator));

    [Theory]
    [InlineData("autor-1", false, true)]
    [InlineData("altcineva", true, true)]
    [InlineData("altcineva", false, false)]
    public void ShowsNotesTo_OnlyAuthorAndModerators(string userId, bool isModerator, bool shows) =>
        Assert.Equal(shows, NewReport().ShowsNotesTo(userId, isModerator));

    // ---- confirmări ----

    [Fact]
    public void Confirm_ByAuthor_IsRejected_OwnReport()
    {
        var error = Assert.Throws<DomainException>(() => NewReport().Confirm("autor-1", Now));

        Assert.Equal("OwnReport", error.Code);
        Assert.Equal(403, error.StatusCode);
    }

    [Theory]
    [InlineData(ReportStatus.Pending, true)]
    [InlineData(ReportStatus.Verified, true)]
    [InlineData(ReportStatus.InRepair, true)]
    [InlineData(ReportStatus.Repaired, false)]
    [InlineData(ReportStatus.Rejected, false)]
    public void Confirm_OnlyActiveStatuses(ReportStatus status, bool allowed)
    {
        var report = ReportIn(status);

        if (allowed)
        {
            report.Confirm("cetatean-1", Now);
            Assert.Single(report.Confirmations);
        }
        else
        {
            var error = Assert.Throws<DomainException>(() => report.Confirm("cetatean-1", Now));
            Assert.Equal("StatusNotConfirmable", error.Code);
            Assert.Equal(409, error.StatusCode);
            Assert.Empty(report.Confirmations);
        }
    }

    [Fact]
    public void Confirm_TwiceBySamePerson_CountsOnce()
    {
        var report = NewReport();

        report.Confirm("cetatean-1", Now);
        report.Confirm("cetatean-1", Now);
        report.Confirm("cetatean-2", Now);

        Assert.Equal(2, report.Confirmations.Count);
    }

    [Fact]
    public void Unconfirm_RemovesOnlyThatPerson_AndIsIdempotent()
    {
        var report = NewReport();
        report.Confirm("cetatean-1", Now);
        report.Confirm("cetatean-2", Now);

        report.Unconfirm("cetatean-1");
        report.Unconfirm("cetatean-1"); // a doua oară nu schimbă nimic
        report.Unconfirm("n-a-confirmat");

        Assert.Equal("cetatean-2", Assert.Single(report.Confirmations).UserId);
    }

    [Fact]
    public void Unconfirm_WorksAfterThePotholeIsRepaired()
    {
        var report = NewReport(ReportStatus.Verified);
        report.Confirm("cetatean-1", Now);
        report.ChangeStatus(ReportStatus.InRepair, null, "moderator", Now);
        report.ChangeStatus(ReportStatus.Repaired, null, "moderator", Now);

        report.Unconfirm("cetatean-1");

        Assert.Empty(report.Confirmations);
    }

    [Fact]
    public void StatusHistory_IsInChronologicalOrder()
    {
        var report = NewReport(ReportStatus.Verified);
        report.ChangeStatus(ReportStatus.InRepair, null, "moderator-1", Now.AddDays(1));
        report.ChangeStatus(ReportStatus.Repaired, null, "moderator-1", Now.AddDays(2));

        Assert.Equal(
            [ReportStatus.Pending, ReportStatus.Verified, ReportStatus.InRepair, ReportStatus.Repaired],
            report.StatusHistory.Select(h => h.Status));
    }
}
