using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace DrumBun.Api.Data.Migrations
{
    /// <summary>
    /// Versiunea rândului din Reports (concurență optimistă la schimbarea statusului). xmin e o coloană de sistem pe
    /// care PostgreSQL o are deja, deci Npgsql nu generează niciun SQL pentru ea: migrația doar actualizează modelul
    /// (verificat cu „dotnet ef migrations script”: doar inserarea în __EFMigrationsHistory).
    /// </summary>
    public partial class AddReportVersion : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<uint>(
                name: "xmin",
                table: "Reports",
                type: "xid",
                rowVersion: true,
                nullable: false,
                defaultValue: 0u);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "xmin",
                table: "Reports");
        }
    }
}
