using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace DrumBun.Api.Data.Migrations
{
    /// <summary>
    /// Index pentru hartă: căutarea „punct în dreptunghiul lng/lat” se face pe Location::geometry
    /// (vezi ReportQueryService.InBoundsAsync). Indexul GiST pe geography rămâne pentru distanțe (/nearby).
    /// E un index pe o expresie, pe care EF nu-l poate descrie în model, deci e scris direct în SQL.
    /// </summary>
    public partial class AddMapIndex : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""
                CREATE INDEX "IX_Reports_Location_Geometry" ON "Reports" USING gist (("Location"::geometry));
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""DROP INDEX "IX_Reports_Location_Geometry";""");
        }
    }
}
