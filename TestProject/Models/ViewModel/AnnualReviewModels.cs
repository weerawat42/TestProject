namespace TestProject.Models.ViewModel;

public class AnnualReviewViewModel
{
    public int ReviewId { get; set; }
    public string CustomerCode { get; set; } = "";
    public int ReviewYear { get; set; }

    public PersonViewModel Owner { get; set; } = new();

    public List<AuthorizationViewModel> Authorizations { get; set; } = new();
}

public class PersonViewModel
{
    public string FirstName { get; set; } = "";
    public string LastName { get; set; } = "";

    public string? HouseNo { get; set; }
    public string? Village { get; set; }
    public string? Moo { get; set; }
    public string? Road { get; set; }

    public string? ProvinceId { get; set; }
    public string? DistrictId { get; set; }
    public string? SubDistrictId { get; set; }
    public string? PostalCode { get; set; }

    public List<CustomerFileViewModel> Files { get; set; } = new();
}

public class AuthorizationViewModel : PersonViewModel
{
    public int AuthorizationId { get; set; }
}

public class CustomerFileViewModel
{
    public long FileId { get; set; }
    public string OwnerType { get; set; } = "";
    public int OwnerId { get; set; }
    public string FileType { get; set; } = "";
    public string FileName { get; set; } = "";
    public string? ContentType { get; set; }
    public long FileSize { get; set; }
}

/* =========================================================
   AJAX Save Request
   ========================================================= */

public class AnnualReviewSaveRequest
{
    public int ReviewId { get; set; }

    public PersonInput Owner { get; set; } = new();

    public List<AuthorizationInput> Authorizations { get; set; } = new();

    public List<int> RemovedAuthorizationIds { get; set; } = new();

    public List<long> DeletedFileIds { get; set; } = new();

    public List<UploadMetadata> Uploads { get; set; } = new();
}

public class PersonInput
{
    public string FirstName { get; set; } = "";
    public string LastName { get; set; } = "";

    public string? HouseNo { get; set; }
    public string? Village { get; set; }
    public string? Moo { get; set; }
    public string? Road { get; set; }

    public string? ProvinceId { get; set; }
    public string? DistrictId { get; set; }
    public string? SubDistrictId { get; set; }
    public string? PostalCode { get; set; }
}

public class AuthorizationInput : PersonInput
{
    public int? AuthorizationId { get; set; }

    // ใช้ระบุผู้รับมอบอำนาจใหม่ก่อนมี AuthorizationId
    public string ClientKey { get; set; } = "";
}

public class UploadMetadata
{
    public int FileIndex { get; set; }

    // OWNER หรือ AUTH
    public string OwnerType { get; set; } = "";

    // ใช้กับ AUTH ที่มีอยู่แล้ว
    public int? AuthorizationId { get; set; }

    // ใช้กับ AUTH ที่เพิ่งเพิ่ม
    public string? ClientKey { get; set; }

    public string FileType { get; set; } = "";
}

public class SaveResult
{
    public bool Success { get; set; }
    public string Message { get; set; } = "";
}

public class DownloadFileResult
{
    public byte[] Content { get; set; } = Array.Empty<byte>();
    public string FileName { get; set; } = "";
    public string ContentType { get; set; } = "application/octet-stream";
}

public class ReviewFileViewModel
{
    public long FileId { get; set; }

    public string OwnerType { get; set; } = string.Empty;

    public int OwnerId { get; set; }

    public string FileType { get; set; } = string.Empty;

    public string FileName { get; set; } = string.Empty;

    public string DownloadUrl { get; set; } = string.Empty;
}