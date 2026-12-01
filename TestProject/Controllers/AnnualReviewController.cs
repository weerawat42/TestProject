using System.Text.Json;
using Microsoft.AspNetCore.Mvc;
using TestProject.Models.ViewModel;
using TestProject.Services.Interface;

namespace TestProject.Web.Controllers;

public class AnnualReviewController : Controller
{
    private readonly IAnnualReviewService _service;

    private readonly JsonSerializerOptions _jsonOptions =
        new(JsonSerializerDefaults.Web);

    public AnnualReviewController(IAnnualReviewService service)
    {
        _service = service;
    }

    [HttpGet]
    public async Task<IActionResult> Edit(int id)
    {
        var model = await _service.GetAsync(id);

        if (model == null)
            return NotFound();

        return View(model);
    }

    [HttpGet]

    public IActionResult Create()
    {
        var model = new AnnualReviewViewModel();

        return View("Edit", model);
    }


    [HttpGet]
    public async Task<IActionResult> GetFiles(int reviewId)
    {
        if (reviewId <= 0)
            return BadRequest(new
            {
                success = false,
                message = "ReviewId ไม่ถูกต้อง"
            });

        var files = await _service.GetFilesAsync(reviewId);

        var result = files.Select(file => new
        {
            fileId = file.FileId,
            ownerType = file.OwnerType,
            ownerId = file.OwnerId,
            fileType = file.FileType,
            fileName = file.FileName,
            downloadUrl = Url.Action(
                "Download",
                "AnnualReview",
                new { fileId = file.FileId })
        });

        return Json(new
        {
            data = result,
            success = true
        });
    }

    [HttpPost]
    [ValidateAntiForgeryToken]
    public async Task<IActionResult> Save(
        [FromForm] string payload,
        [FromForm] List<IFormFile> files)
    {
        try
        {
            var request =
                JsonSerializer.Deserialize<AnnualReviewSaveRequest>(
                    payload,
                    _jsonOptions);

            if (request == null)
            {
                return BadRequest(new
                {
                    success = false,
                    message = "ข้อมูลไม่ถูกต้อง"
                });
            }

            var result = await _service.SaveAsync(
                request,
                files ?? new List<IFormFile>());

            if (!result.Success)
                return BadRequest(result);

            return Ok(result);
        }
        catch (JsonException)
        {
            return BadRequest(new
            {
                success = false,
                message = "รูปแบบ JSON ไม่ถูกต้อง"
            });
        }
    }

    [HttpGet]
    public async Task<IActionResult> Download(long id)
    {
        var file = await _service.DownloadAsync(id);

        if (file == null)
            return NotFound();

        return File(
            file.Content,
            file.ContentType,
            file.FileName);
    }
}