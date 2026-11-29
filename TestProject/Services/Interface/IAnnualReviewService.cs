
using TestProject.Models.ViewModel;

namespace TestProject.Services.Interface;

public interface IAnnualReviewService
{
    Task<AnnualReviewViewModel?> GetAsync(int reviewId);

    Task<SaveResult> SaveAsync(
        AnnualReviewSaveRequest request,
        List<IFormFile> files);

    Task<DownloadFileResult?> DownloadAsync(long fileId);

    Task<List<ReviewFileViewModel>> GetFilesAsync(int reviewId);
}