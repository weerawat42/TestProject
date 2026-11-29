
using System.Data;
using Dapper;
using Microsoft.Data.SqlClient;
using TestProject.Models.ViewModel;
using TestProject.Repositories.Interface;

namespace TestProject.Repositories;

public class AnnualReviewRepository : IAnnualReviewRepository
{
    private readonly string _connectionString;

    public AnnualReviewRepository(IConfiguration configuration)
    {
        _connectionString =
            configuration.GetConnectionString("DefaultConnection")
            ?? throw new InvalidOperationException(
                "DefaultConnection not configured.");
    }

    public async Task<AnnualReviewViewModel?> GetAsync(int reviewId)
    {
        await using var connection =
            new SqlConnection(_connectionString);

        const string reviewSql = """
            SELECT
                r.ReviewId,
                r.CustomerCode,
                r.ReviewYear,
                c.FirstName,
                c.LastName,
                c.HouseNo,
                c.Village,
                c.Moo,
                c.Road,
                c.ProvinceId,
                c.DistrictId,
                c.SubDistrictId,
                c.PostalCode
            FROM dbo.AnnualReview r
            INNER JOIN dbo.CustomerInfo c
                ON c.CustomerCode = r.CustomerCode
            WHERE r.ReviewId = @ReviewId;
            """;

        var review =
            await connection.QuerySingleOrDefaultAsync<AnnualReviewViewModel>(
                reviewSql,
                new { ReviewId = reviewId });

        if (review == null)
            return null;

        const string ownerSql = """
            SELECT
                FirstName,
                LastName,
                HouseNo,
                Village,
                Moo,
                Road,
                ProvinceId,
                DistrictId,
                SubDistrictId,
                PostalCode
            FROM dbo.CustomerInfo
            WHERE CustomerCode = @CustomerCode;
            """;

        review.Owner =
            await connection.QuerySingleAsync<PersonViewModel>(
                ownerSql,
                new { review.CustomerCode });

        const string authSql = """
            SELECT
                AuthorizationId,
                FirstName,
                LastName,
                HouseNo,
                Village,
                Moo,
                Road,
                ProvinceId,
                DistrictId,
                SubDistrictId,
                PostalCode
            FROM dbo.[Authorization]
            WHERE ReviewId = @ReviewId
              AND IsDeleted = 0
            ORDER BY AuthorizationId;
            """;

        review.Authorizations =
            (await connection.QueryAsync<AuthorizationViewModel>(
                authSql,
                new { ReviewId = reviewId })).ToList();

        const string fileSql = """
            SELECT
                FileId,
                OwnerType,
                OwnerId,
                FileType,
                FileName,
                ContentType,
                FileSize
            FROM dbo.CustomerFiles
            WHERE ReviewId = @ReviewId
              AND IsDeleted = 0;
            """;

        var allFiles =
            (await connection.QueryAsync<CustomerFileViewModel>(
                fileSql,
                new { ReviewId = reviewId })).ToList();

        review.Owner.Files = allFiles
            .Where(x => x.OwnerType == "OWNER" && x.OwnerId == 0)
            .ToList();

        foreach (var authorization in review.Authorizations)
        {
            authorization.Files = allFiles
                .Where(x =>
                    x.OwnerType == "AUTH" &&
                    x.OwnerId == authorization.AuthorizationId)
                .ToList();
        }

        return review;
    }

    public async Task<T> ExecuteInTransactionAsync<T>(Func<IAnnualReviewRepositoryTransaction, Task<T>> action)
    {
        await using var connection =
            new SqlConnection(_connectionString);

        await connection.OpenAsync();

        await using var transaction =
            (SqlTransaction)await connection.BeginTransactionAsync(
                IsolationLevel.Serializable);

        try
        {
            var repositoryTransaction =
                new AnnualReviewRepositoryTransaction(
                    connection,
                    transaction);

            var result = await action(repositoryTransaction);

            await transaction.CommitAsync();

            return result;
        }
        catch
        {
            await transaction.RollbackAsync();
            throw;
        }
    }

    public async Task<DownloadFileResult?> DownloadAsync(long fileId)
    {
        await using var connection =
            new SqlConnection(_connectionString);

        const string sql = """
            SELECT
                FileName,
                ContentType,
                FileBase64
            FROM dbo.CustomerFiles
            WHERE FileId = @FileId
              AND IsDeleted = 0;
            """;

        var file = await connection.QuerySingleOrDefaultAsync<dynamic>(
            sql,
            new { FileId = fileId });

        if (file == null)
            return null;

        try
        {
            return new DownloadFileResult
            {
                FileName = (string)file.FileName,
                ContentType = (string?)file.ContentType
                    ?? "application/octet-stream",
                Content = Convert.FromBase64String(
                    (string)file.FileBase64)
            };
        }
        catch (FormatException)
        {
            return null;
        }
    }

    public async Task<List<ReviewFileViewModel>> GetFilesAsync(int reviewId)
    {
        await using var connection =
            new SqlConnection(_connectionString);

        const string sql = """
        SELECT
            FileId,
            OwnerType,
            OwnerId,
            FileType,
            FileName
        FROM dbo.CustomerFiles
        WHERE ReviewId = @ReviewId
          AND IsDeleted = 0
        ORDER BY FileId;
        """;

        var files = await connection.QueryAsync<ReviewFileViewModel>(
            sql,
            new { ReviewId = reviewId });

        return files.ToList();
    }
}

internal sealed class AnnualReviewRepositoryTransaction : IAnnualReviewRepositoryTransaction
{
    private readonly SqlConnection _connection;
    private readonly SqlTransaction _transaction;

    public AnnualReviewRepositoryTransaction(
        SqlConnection connection,
        SqlTransaction transaction)
    {
        _connection = connection;
        _transaction = transaction;
    }

    public async Task<dynamic?> GetReviewAsync(int reviewId)
    {
        const string sql = """
            SELECT
                r.ReviewId,
                r.CustomerCode,
                c.FirstName,
                c.LastName,
                c.HouseNo,
                c.Village,
                c.Moo,
                c.Road,
                c.ProvinceId,
                c.DistrictId,
                c.SubDistrictId,
                c.PostalCode
            FROM dbo.AnnualReview r
            INNER JOIN dbo.CustomerInfo c
                ON c.CustomerCode = r.CustomerCode
            WHERE r.ReviewId = @ReviewId;
            """;

        return await _connection.QuerySingleOrDefaultAsync<dynamic>(
            sql,
            new { ReviewId = reviewId },
            _transaction);
    }

    public async Task<List<dynamic>> GetAuthorizationsAsync(
        int reviewId)
    {
        const string sql = """
            SELECT *
            FROM dbo.[Authorization]
            WHERE ReviewId = @ReviewId
              AND IsDeleted = 0;
            """;

        return (await _connection.QueryAsync<dynamic>(
            sql,
            new { ReviewId = reviewId },
            _transaction)).ToList();
    }

    public async Task<int> CountValidDeletedFilesAsync(
        int reviewId,
        List<long> fileIds)
    {
        if (fileIds.Count == 0)
            return 0;

        const string sql = """
            SELECT COUNT_BIG(*)
            FROM dbo.CustomerFiles
            WHERE ReviewId = @ReviewId
              AND IsDeleted = 0
              AND FileId IN @FileIds;
            """;

        var count = await _connection.ExecuteScalarAsync<long>(
            sql,
            new { ReviewId = reviewId, FileIds = fileIds },
            _transaction);

        return checked((int)count);
    }

    public async Task UpdateOwnerAsync(
        string customerCode,
        PersonInput owner)
    {
        const string sql = """
            UPDATE dbo.CustomerInfo
            SET
                FirstName = @FirstName,
                LastName = @LastName,
                HouseNo = @HouseNo,
                Village = @Village,
                Moo = @Moo,
                Road = @Road,
                ProvinceId = @ProvinceId,
                DistrictId = @DistrictId,
                SubDistrictId = @SubDistrictId,
                PostalCode = @PostalCode,
                UpdatedAt = SYSDATETIME()
            WHERE CustomerCode = @CustomerCode;
            """;

        await _connection.ExecuteAsync(
            sql,
            new
            {
                owner.FirstName,
                owner.LastName,
                owner.HouseNo,
                owner.Village,
                owner.Moo,
                owner.Road,
                owner.ProvinceId,
                owner.DistrictId,
                owner.SubDistrictId,
                owner.PostalCode,
                CustomerCode = customerCode
            },
            _transaction);
    }

    public async Task RemoveAuthorizationsAsync(
        int reviewId,
        HashSet<int> ids)
    {
        const string sql = """
            UPDATE dbo.[Authorization]
            SET IsDeleted = 1,
                UpdatedAt = SYSDATETIME()
            WHERE ReviewId = @ReviewId
              AND AuthorizationId IN @Ids;

            UPDATE dbo.CustomerFiles
            SET IsDeleted = 1,
                UpdatedAt = SYSDATETIME()
            WHERE ReviewId = @ReviewId
              AND OwnerType = 'AUTH'
              AND OwnerId IN @Ids
              AND IsDeleted = 0;
            """;

        await _connection.ExecuteAsync(
            sql,
            new { ReviewId = reviewId, Ids = ids },
            _transaction);
    }

    public async Task DeleteFilesAsync(
        int reviewId,
        List<long> fileIds)
    {
        const string sql = """
            UPDATE dbo.CustomerFiles
            SET IsDeleted = 1,
                UpdatedAt = SYSDATETIME()
            WHERE ReviewId = @ReviewId
              AND FileId IN @FileIds
              AND IsDeleted = 0;
            """;

        await _connection.ExecuteAsync(
            sql,
            new { ReviewId = reviewId, FileIds = fileIds },
            _transaction);
    }

    public async Task<int> InsertAuthorizationAsync(
        int reviewId,
        PersonInput person)
    {
        const string sql = """
            INSERT INTO dbo.[Authorization]
            (
                ReviewId,
                FirstName,
                LastName,
                HouseNo,
                Village,
                Moo,
                Road,
                ProvinceId,
                DistrictId,
                SubDistrictId,
                PostalCode
            )
            VALUES
            (
                @ReviewId,
                @FirstName,
                @LastName,
                @HouseNo,
                @Village,
                @Moo,
                @Road,
                @ProvinceId,
                @DistrictId,
                @SubDistrictId,
                @PostalCode
            );

            SELECT CAST(SCOPE_IDENTITY() AS INT);
            """;

        return await _connection.ExecuteScalarAsync<int>(
            sql,
            new
            {
                ReviewId = reviewId,
                person.FirstName,
                person.LastName,
                person.HouseNo,
                person.Village,
                person.Moo,
                person.Road,
                person.ProvinceId,
                person.DistrictId,
                person.SubDistrictId,
                person.PostalCode
            },
            _transaction);
    }

    public async Task UpdateAuthorizationAsync(
        int reviewId,
        int authorizationId,
        PersonInput person)
    {
        const string sql = """
            UPDATE dbo.[Authorization]
            SET
                FirstName = @FirstName,
                LastName = @LastName,
                HouseNo = @HouseNo,
                Village = @Village,
                Moo = @Moo,
                Road = @Road,
                ProvinceId = @ProvinceId,
                DistrictId = @DistrictId,
                SubDistrictId = @SubDistrictId,
                PostalCode = @PostalCode,
                UpdatedAt = SYSDATETIME()
            WHERE ReviewId = @ReviewId
              AND AuthorizationId = @AuthorizationId
              AND IsDeleted = 0;
            """;

        await _connection.ExecuteAsync(
            sql,
            new
            {
                ReviewId = reviewId,
                AuthorizationId = authorizationId,
                person.FirstName,
                person.LastName,
                person.HouseNo,
                person.Village,
                person.Moo,
                person.Road,
                person.ProvinceId,
                person.DistrictId,
                person.SubDistrictId,
                person.PostalCode
            },
            _transaction);
    }

    public async Task<bool> IsAuthorizationValidAsync(
        int reviewId,
        int authorizationId)
    {
        const string sql = """
            SELECT COUNT(1)
            FROM dbo.[Authorization]
            WHERE ReviewId = @ReviewId
              AND AuthorizationId = @AuthorizationId
              AND IsDeleted = 0;
            """;

        var count = await _connection.ExecuteScalarAsync<int>(
            sql,
            new { ReviewId = reviewId, AuthorizationId = authorizationId },
            _transaction);

        return count == 1;
    }

    public async Task InsertFileAsync(
        int reviewId,
        string ownerType,
        int ownerId,
        string fileType,
        string fileName,
        string contentType,
        byte[] content,
        long fileSize)
    {
        const string sql = """
            INSERT INTO dbo.CustomerFiles
            (
                ReviewId,
                OwnerType,
                OwnerId,
                FileType,
                FileName,
                ContentType,
                FileBase64,
                FileSize
            )
            VALUES
            (
                @ReviewId,
                @OwnerType,
                @OwnerId,
                @FileType,
                @FileName,
                @ContentType,
                @FileBase64,
                @FileSize
            );
            """;

        await _connection.ExecuteAsync(
            sql,
            new
            {
                ReviewId = reviewId,
                OwnerType = ownerType,
                OwnerId = ownerId,
                FileType = fileType,
                FileName = fileName,
                ContentType = contentType,
                FileBase64 = Convert.ToBase64String(content),
                FileSize = fileSize
            },
            _transaction);
    }

    
}
