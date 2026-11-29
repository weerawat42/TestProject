
using TestProject.Models.ViewModel;
using TestProject.Repositories.Interface;
using TestProject.Services.Interface;

namespace TestProject.Services;

public class AnnualReviewService : IAnnualReviewService
{
    private readonly IAnnualReviewRepository _repository;

    private const long MaxFileSize = 10 * 1024 * 1024;

    private static readonly HashSet<string> AllowedExtensions =
        new(StringComparer.OrdinalIgnoreCase)
        {
            ".pdf", ".jpg", ".jpeg", ".png"
        };

    public AnnualReviewService(
        IAnnualReviewRepository repository)
    {
        _repository = repository;
    }

    public Task<AnnualReviewViewModel?> GetAsync(int reviewId)
    {
        return _repository.GetAsync(reviewId);
    }

    public async Task<List<ReviewFileViewModel>> GetFilesAsync(int reviewId)
    {
        if (reviewId <= 0)
            throw new ArgumentException("ReviewId ไม่ถูกต้อง");

        return await _repository.GetFilesAsync(reviewId);
    }

    public async Task<DownloadFileResult?> DownloadAsync(long fileId)
    {
        return await _repository.DownloadAsync(fileId);
    }

    public async Task<SaveResult> SaveAsync(
        AnnualReviewSaveRequest request,
        List<IFormFile> files)
    {
        var validation = ValidateRequest(request, files);

        if (validation != null)
            return Fail(validation);

        try
        {
            return await _repository.ExecuteInTransactionAsync(
                async transaction =>
                {
                    var currentOwner =
                        await transaction.GetReviewAsync(request.ReviewId);

                    if (currentOwner == null)
                        throw new InvalidOperationException(
                            "ไม่พบข้อมูลแบบประจำปี");

                    var customerCode = (string)currentOwner.CustomerCode;

                    var currentAuth =
                        await transaction.GetAuthorizationsAsync(
                            request.ReviewId);

                    var currentAuthIds = currentAuth
                        .Select(x => (int)x.AuthorizationId)
                        .ToHashSet();

                    var submittedAuthIds = request.Authorizations
                        .Where(x => x.AuthorizationId.HasValue)
                        .Select(x => x.AuthorizationId!.Value)
                        .ToHashSet();

                    var removedIds =
                        request.RemovedAuthorizationIds.ToHashSet();

                    ValidateAuthorizationIds(
                        currentAuthIds,
                        submittedAuthIds,
                        removedIds);

                    var newFilesByOwner = request.Uploads
                        .GroupBy(GetUploadOwnerKey)
                        .ToDictionary(
                            x => x.Key,
                            x => x.Select(y => y.FileType).ToList());

                    // ตรวจสอบเอกสารเจ้าของข้อมูล
                    ValidateRequiredDocuments(
                        currentOwner,
                        request.Owner,
                        "OWNER",
                        0,
                        null,
                        newFilesByOwner);

                    // ตรวจสอบเอกสารผู้รับมอบอำนาจเดิม
                    foreach (var input in request.Authorizations)
                    {
                        if (!input.AuthorizationId.HasValue)
                            continue;

                        var oldPerson = currentAuth.Single(
                            x => (int)x.AuthorizationId ==
                                 input.AuthorizationId.Value);

                        ValidateRequiredDocuments(
                            oldPerson,
                            input,
                            "AUTH",
                            input.AuthorizationId.Value,
                            null,
                            newFilesByOwner);
                    }

                    // ตรวจสอบเจ้าของไฟล์
                    ValidateUploadOwners(
                        request,
                        submittedAuthIds);

                    // ตรวจสอบไฟล์ที่ต้องการลบ
                    if (request.DeletedFileIds.Count > 0)
                    {
                        var validCount =
                            await transaction.CountValidDeletedFilesAsync(
                                request.ReviewId,
                                request.DeletedFileIds);

                        if (validCount != request.DeletedFileIds.Count)
                        {
                            throw new InvalidOperationException(
                                "พบไฟล์ที่ไม่มีอยู่หรือไม่อยู่ในแบบประจำปีนี้");
                        }
                    }

                    // Update Owner
                    await transaction.UpdateOwnerAsync(
                        customerCode,
                        request.Owner);

                    // Remove Authorization
                    if (removedIds.Count > 0)
                    {
                        await transaction.RemoveAuthorizationsAsync(
                            request.ReviewId,
                            removedIds);
                    }

                    // Delete Files
                    if (request.DeletedFileIds.Count > 0)
                    {
                        await transaction.DeleteFilesAsync(
                            request.ReviewId,
                            request.DeletedFileIds);
                    }

                    // Insert / Update Authorization
                    var authorizationIds = new Dictionary<string, int>();

                    foreach (var person in request.Authorizations)
                    {
                        int authorizationId;

                        if (person.AuthorizationId.HasValue)
                        {
                            authorizationId =
                                person.AuthorizationId.Value;

                            await transaction.UpdateAuthorizationAsync(
                                request.ReviewId,
                                authorizationId,
                                person);
                        }
                        else
                        {
                            authorizationId =
                                await transaction.InsertAuthorizationAsync(
                                    request.ReviewId,
                                    person);
                        }

                        authorizationIds.Add(
                            person.ClientKey,
                            authorizationId);
                    }

                    // Insert Files
                    foreach (var metadata in request.Uploads)
                    {
                        var file = files[metadata.FileIndex];

                        var ownerId = 0;

                        if (metadata.OwnerType == "AUTH")
                        {
                            if (metadata.AuthorizationId.HasValue)
                            {
                                ownerId = metadata.AuthorizationId.Value;
                            }
                            else
                            {
                                ownerId =
                                    authorizationIds[metadata.ClientKey!];
                            }

                            var valid =
                                await transaction.IsAuthorizationValidAsync(
                                    request.ReviewId,
                                    ownerId);

                            if (!valid)
                            {
                                throw new InvalidOperationException(
                                    "ผู้รับมอบอำนาจไม่ถูกต้อง");
                            }
                        }

                        await using var stream = new MemoryStream();

                        await file.CopyToAsync(stream);

                        await transaction.InsertFileAsync(
                            request.ReviewId,
                            metadata.OwnerType,
                            ownerId,
                            metadata.FileType,
                            Path.GetFileName(file.FileName),
                            file.ContentType,
                            stream.ToArray(),
                            file.Length);
                    }

                    return new SaveResult
                    {
                        Success = true,
                        Message = "บันทึกข้อมูลเรียบร้อยแล้ว"
                    };
                });
        }
        catch (Exception ex)
        {
            return Fail(ex.Message);
        }
    }

    private static string? ValidateRequest(
        AnnualReviewSaveRequest request,
        List<IFormFile>? files)
    {
        if (request.ReviewId <= 0)
            return "ReviewId ไม่ถูกต้อง";

        if (request.Owner == null)
            return "ไม่พบข้อมูลเจ้าของข้อมูล";

        if (request.Authorizations == null)
            return "ข้อมูลผู้รับมอบอำนาจไม่ถูกต้อง";

        if (request.Uploads == null)
            return "ข้อมูลไฟล์แนบไม่ถูกต้อง";

        if (request.RemovedAuthorizationIds == null ||
            request.DeletedFileIds == null)
            return "ข้อมูลการลบไม่ถูกต้อง";

        files ??= new List<IFormFile>();

        if (request.Authorizations.Any(x =>
            string.IsNullOrWhiteSpace(x.ClientKey)))
        {
            return "ไม่พบ ClientKey ของผู้รับมอบอำนาจ";
        }

        if (request.Authorizations
            .GroupBy(x => x.ClientKey)
            .Any(x => x.Count() > 1))
        {
            return "พบ ClientKey ซ้ำกัน";
        }

        if (request.Authorizations
            .Where(x => x.AuthorizationId.HasValue)
            .GroupBy(x => x.AuthorizationId)
            .Any(x => x.Count() > 1))
        {
            return "พบ AuthorizationId ซ้ำกัน";
        }

        if (request.Authorizations.Any(x =>
            x.AuthorizationId.HasValue &&
            x.AuthorizationId.Value <= 0))
        {
            return "AuthorizationId ไม่ถูกต้อง";
        }

        if (request.DeletedFileIds
            .GroupBy(x => x)
            .Any(x => x.Count() > 1))
        {
            return "พบ FileId ซ้ำกัน";
        }

        var indexes = request.Uploads
            .Select(x => x.FileIndex)
            .ToList();

        if (indexes.Any(x => x < 0 || x >= files.Count) ||
            indexes.Distinct().Count() != indexes.Count ||
            indexes.Count != files.Count)
        {
            return "ข้อมูลไฟล์แนบไม่ถูกต้อง";
        }

        foreach (var file in files)
        {
            var error = ValidateFile(file);

            if (error != null)
                return error;
        }

        return null;
    }

    private static void ValidateAuthorizationIds(
        HashSet<int> currentIds,
        HashSet<int> submittedIds,
        HashSet<int> removedIds)
    {
        if (!submittedIds.IsSubsetOf(currentIds))
            throw new InvalidOperationException(
                "พบผู้รับมอบอำนาจที่ไม่ได้อยู่ในแบบประจำปีนี้");

        if (!removedIds.IsSubsetOf(currentIds))
            throw new InvalidOperationException(
                "พบ AuthorizationId ที่ไม่ถูกต้อง");

        if (submittedIds.Overlaps(removedIds))
            throw new InvalidOperationException(
                "ไม่สามารถแก้ไขและลบผู้รับมอบอำนาจคนเดียวกันได้");
    }

    private static void ValidateUploadOwners(
        AnnualReviewSaveRequest request,
        HashSet<int> submittedAuthIds)
    {
        foreach (var metadata in request.Uploads)
        {
            if (metadata.OwnerType == "OWNER")
            {
                if (metadata.AuthorizationId.HasValue ||
                    !string.IsNullOrWhiteSpace(metadata.ClientKey))
                {
                    throw new InvalidOperationException(
                        "ข้อมูลเจ้าของไฟล์ไม่ถูกต้อง");
                }
            }
            else if (metadata.OwnerType == "AUTH")
            {
                if (metadata.AuthorizationId.HasValue)
                {
                    if (!submittedAuthIds.Contains(
                        metadata.AuthorizationId.Value))
                    {
                        throw new InvalidOperationException(
                            "ไม่พบผู้รับมอบอำนาจสำหรับไฟล์นี้");
                    }
                }
                else if (
                    string.IsNullOrWhiteSpace(metadata.ClientKey) ||
                    !request.Authorizations.Any(x =>
                        !x.AuthorizationId.HasValue &&
                        x.ClientKey == metadata.ClientKey))
                {
                    throw new InvalidOperationException(
                        "ไม่พบผู้รับมอบอำนาจใหม่สำหรับไฟล์นี้");
                }
            }
            else
            {
                throw new InvalidOperationException(
                    "OwnerType ไม่ถูกต้อง");
            }

            if (!new[] { "NAME_1", "NAME_2", "NAME_3", "ADDRESS" }
                .Contains(metadata.FileType))
            {
                throw new InvalidOperationException(
                    "FileType ไม่ถูกต้อง");
            }
        }
    }

    private static void ValidateRequiredDocuments(
        dynamic oldPerson,
        PersonInput newPerson,
        string ownerType,
        int ownerId,
        string? clientKey,
        Dictionary<string, List<string>> uploadMap)
    {
        var nameChanged =
            !Same((string?)oldPerson.FirstName, newPerson.FirstName) ||
            !Same((string?)oldPerson.LastName, newPerson.LastName);

        var addressChanged =
            !Same((string?)oldPerson.HouseNo, newPerson.HouseNo) ||
            !Same((string?)oldPerson.Village, newPerson.Village) ||
            !Same((string?)oldPerson.Moo, newPerson.Moo) ||
            !Same((string?)oldPerson.Road, newPerson.Road) ||
            !Same((string?)oldPerson.ProvinceId, newPerson.ProvinceId) ||
            !Same((string?)oldPerson.DistrictId, newPerson.DistrictId) ||
            !Same((string?)oldPerson.SubDistrictId, newPerson.SubDistrictId) ||
            !Same((string?)oldPerson.PostalCode, newPerson.PostalCode);

        var key = ownerType == "OWNER"
            ? "OWNER:0"
            : $"AUTH:{ownerId}";

        if (ownerType == "AUTH" &&
            !string.IsNullOrWhiteSpace(clientKey))
        {
            key = $"AUTH:{clientKey}";
        }

        uploadMap.TryGetValue(key, out var uploadedTypes);

        uploadedTypes ??= new List<string>();

        if (nameChanged)
        {
            foreach (var type in new[]
                { "NAME_1", "NAME_2", "NAME_3" })
            {
                if (uploadedTypes.Count(x => x == type) != 1)
                {
                    throw new InvalidOperationException(
                        $"กรุณาแนบเอกสาร {type} ให้ครบ 1 ไฟล์");
                }
            }
        }

        if (addressChanged &&
            uploadedTypes.Count(x => x == "ADDRESS") != 1)
        {
            throw new InvalidOperationException(
                "กรุณาแนบเอกสารเปลี่ยนที่อยู่ 1 ไฟล์");
        }
    }

    private static string GetUploadOwnerKey(UploadMetadata item)
    {
        if (item.OwnerType == "OWNER")
            return "OWNER:0";

        if (item.AuthorizationId.HasValue)
            return $"AUTH:{item.AuthorizationId.Value}";

        return $"AUTH:{item.ClientKey}";
    }

    private static bool Same(string? oldValue, string? newValue)
    {
        return string.Equals(
            oldValue?.Trim() ?? "",
            newValue?.Trim() ?? "",
            StringComparison.OrdinalIgnoreCase);
    }

    private static string? ValidateFile(IFormFile file)
    {
        if (file.Length <= 0)
            return "พบไฟล์ว่าง";

        if (file.Length > MaxFileSize)
            return "ไฟล์ต้องมีขนาดไม่เกิน 10 MB";

        if (!AllowedExtensions.Contains(
            Path.GetExtension(file.FileName)))
        {
            return "รองรับเฉพาะ PDF, JPG, JPEG และ PNG";
        }

        return null;
    }

    private static SaveResult Fail(string message)
    {
        return new SaveResult
        {
            Success = false,
            Message = message
        };
    }
}
