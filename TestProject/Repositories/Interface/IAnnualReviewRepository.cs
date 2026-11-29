
using TestProject.Models.ViewModel;

namespace TestProject.Repositories.Interface;

public interface IAnnualReviewRepository
{
    Task<AnnualReviewViewModel?> GetAsync(int reviewId);

    Task<T> ExecuteInTransactionAsync<T>(
        Func<IAnnualReviewRepositoryTransaction, Task<T>> action);

    Task<DownloadFileResult?> DownloadAsync(long fileId);

    Task<List<ReviewFileViewModel>> GetFilesAsync(int reviewId);
}

public interface IAnnualReviewRepositoryTransaction
{
    Task<dynamic?> GetReviewAsync(int reviewId);

    Task<List<dynamic>> GetAuthorizationsAsync(int reviewId);

    Task<int> CountValidDeletedFilesAsync(
        int reviewId,
        List<long> fileIds);

    Task UpdateOwnerAsync(
        string customerCode,
        PersonInput owner);

    Task RemoveAuthorizationsAsync(
        int reviewId,
        HashSet<int> ids);

    Task DeleteFilesAsync(
        int reviewId,
        List<long> fileIds);

    Task<int> InsertAuthorizationAsync(
        int reviewId,
        PersonInput person);

    Task UpdateAuthorizationAsync(
        int reviewId,
        int authorizationId,
        PersonInput person);

    Task InsertFileAsync(
        int reviewId,
        string ownerType,
        int ownerId,
        string fileType,
        string fileName,
        string contentType,
        byte[] content,
        long fileSize);

    Task<bool> IsAuthorizationValidAsync(
        int reviewId,
        int authorizationId);

   
}
