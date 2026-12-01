
(() => {
    "use strict";

    // ==================================================
    // INITIALIZE
    // ==================================================

    const form = document.getElementById("annualReviewForm");
    if (!form) return;

    const authorizationList = document.getElementById("authorizationList");
    const template = document.getElementById("authorizationTemplate");

    const reviewId = Number(
        document.getElementById("reviewId")?.value || 0
    );

    const deletedFileIds = new Set();
    const removedAuthorizationIds = new Set();

    let allFiles = [];
    let clientIndex = 0;
    let isSaving = false;

    const FILE_TYPES = {
        NAME_1: "เอกสารเปลี่ยนชื่อ 1",
        NAME_2: "เอกสารเปลี่ยนชื่อ 2",
        NAME_3: "เอกสารเปลี่ยนชื่อ 3",
        ADDRESS: "เอกสารเปลี่ยนที่อยู่"
    };

    const NAME_FILE_TYPES = [
        "NAME_1",
        "NAME_2",
        "NAME_3"
    ];

    const ADDRESS_FILE_TYPES = [
        "ADDRESS"
    ];

    const ALLOWED_EXTENSIONS = [
        ".pdf",
        ".jpg",
        ".jpeg",
        ".png",
        ".heic",
        ".heif"
    ];

    const MAX_FILE_SIZE = 10 * 1024 * 1024;

    // ==================================================
    // COMMON HELPERS
    // ==================================================

    const normalize = value =>
        String(value ?? "").trim().toLowerCase();

    const getValue = (card, selector) =>
        card.querySelector(selector)?.value ?? "";

    function getAddress(card) {
        const address = {};

        card.querySelectorAll(".address-field").forEach(input => {
            address[input.dataset.field] = input.value.trim();
        });

        return address;
    }

    function getPerson(card) {
        return {
            FirstName: getValue(card, ".person-firstname").trim(),
            LastName: getValue(card, ".person-lastname").trim(),
            ...getAddress(card)
        };
    }

    function getOwnerMetadata(card) {
        const ownerId = Number(card.dataset.ownerId || 0);

        if (card.dataset.ownerType === "OWNER") {
            return {
                OwnerType: "OWNER",
                OwnerId: ownerId,
                AuthorizationId: null,
                ClientKey: null
            };
        }

        return {
            OwnerType: "AUTH",
            OwnerId: ownerId,
            AuthorizationId: ownerId > 0 ? ownerId : null,
            ClientKey: card.dataset.clientKey || null
        };
    }

    function isSameOwner(file, metadata) {
        if (file.ownerType !== metadata.OwnerType) {
            return false;
        }

        if (metadata.OwnerType === "OWNER") {
            return Number(file.ownerId || 0) === metadata.OwnerId;
        }

        if (metadata.AuthorizationId) {
            return Number(file.ownerId || 0) === metadata.AuthorizationId;
        }

        return Number(file.ownerId || 0) === 0 &&
            file.clientKey === metadata.ClientKey;
    }

    // ==================================================
    // CHANGE DETECTION
    // ==================================================

    function getChanges(card) {
        const current = getPerson(card);

        const oldAddress = JSON.parse(
            card.dataset.oldAddress || "{}"
        );

        const nameChanged =
            normalize(card.dataset.oldName) !==
            normalize(current.FirstName) ||
            normalize(card.dataset.oldLastName) !==
            normalize(current.LastName);

        const addressChanged = Object.keys(current)
            .filter(key =>
                key !== "FirstName" &&
                key !== "LastName"
            )
            .some(key =>
                normalize(oldAddress[key]) !==
                normalize(current[key])
            );

        return {
            nameChanged,
            addressChanged
        };
    }

    function getRequiredFileTypes(card) {
        const changes = getChanges(card);
        const required = [];

        if (changes.nameChanged) {
            required.push(...NAME_FILE_TYPES);
        }

        if (changes.addressChanged) {
            required.push(...ADDRESS_FILE_TYPES);
        }

        return required;
    }

    // ==================================================
    // INITIALIZE OLD DATA
    // ==================================================

    function initializeCard(card) {
        if (card.dataset.oldAddress !== undefined) {
            return;
        }

        const person = getPerson(card);

        card.dataset.oldName = person.FirstName;
        card.dataset.oldLastName = person.LastName;

        const address = {};

        Object.keys(person).forEach(key => {
            if (
                key !== "FirstName" &&
                key !== "LastName"
            ) {
                address[key] = person[key];
            }
        });

        card.dataset.oldAddress = JSON.stringify(address);
    }

    // ==================================================
    // FILE HELPERS
    // ==================================================

    function getFileExtension(fileName) {
        const index = fileName.lastIndexOf(".");

        return index >= 0
            ? fileName.substring(index).toLowerCase()
            : "";
    }

    function getFileIcon(fileName) {
        const extension = getFileExtension(fileName);

        if (extension === ".pdf") return "PDF";

        if (
            [".jpg", ".jpeg", ".png", ".heic", ".heif"].includes(extension)
        ) {
            return "IMG";
        }

        return "FILE";
    }

    function getCardFiles(card) {
        const metadata = getOwnerMetadata(card);

        return allFiles.filter(file =>
            isSameOwner(file, metadata)
        );
    }

    function getFileByType(card, fileType) {
        return getCardFiles(card).find(file =>
            file.fileType === fileType
        ) || null;
    }

    // ==================================================
    // DELETE OLD FILES
    // ==================================================

    function deleteAllOldFiles(card) {
        const metadata = getOwnerMetadata(card);

        const oldFiles = allFiles.filter(file =>
            file.fileId > 0 &&
            isSameOwner(file, metadata)
        );

        oldFiles.forEach(file => {
            deletedFileIds.add(Number(file.fileId));
        });

        allFiles = allFiles.filter(file =>
            !(
                file.fileId > 0 &&
                isSameOwner(file, metadata)
            )
        );
    }

    // ==================================================
    // RESTORE OLD FILES
    // ==================================================

    function restoreOldFiles(card) {
        const metadata = getOwnerMetadata(card);

        const restoredIds = [];

        deletedFileIds.forEach(id => {
            restoredIds.push(id);
        });

        // ใช้ Snapshot เพื่อคืนไฟล์ที่ถูกนำออกจาก allFiles
        const snapshot = card._oldFiles || [];

        snapshot.forEach(file => {
            if (
                !allFiles.some(current =>
                    Number(current.fileId) === Number(file.fileId)
                )
            ) {
                allFiles.push(file);
            }

            deletedFileIds.delete(Number(file.fileId));
        });
    }

    // ==================================================
    // CHANGE STATE
    // ==================================================

    function checkCardChanges(card) {
        const changes = getChanges(card);

        const hasChanged =
            changes.nameChanged ||
            changes.addressChanged;

        const alreadyDeleted =
            card.dataset.oldFilesDeleted === "true";

        if (hasChanged && !alreadyDeleted) {
            card._oldFiles = allFiles.filter(file =>
                file.fileId > 0 &&
                isSameOwner(file, getOwnerMetadata(card))
            );

            deleteAllOldFiles(card);

            card.dataset.oldFilesDeleted = "true";
        }

        if (!hasChanged && alreadyDeleted) {
            restoreOldFiles(card);

            card.dataset.oldFilesDeleted = "false";
        }

        renderFiles(card);
    }

    // ==================================================
    // FILE UI
    // ==================================================

    function createFileItem(file) {
        const item = document.createElement("div");

        item.className = "file-item";
        item.dataset.fileId = file.fileId ?? "";
        item.dataset.fileType = file.fileType;

        const info = document.createElement("div");
        info.className = "file-info";

        const icon = document.createElement("span");
        icon.className = "file-icon";
        icon.textContent = getFileIcon(file.fileName);

        const details = document.createElement("div");
        details.className = "min-w-0";

        const name = document.createElement("div");
        name.className = "file-name";
        name.textContent = file.fileName;

        const meta = document.createElement("div");
        meta.className = "file-meta";
        meta.textContent =
            FILE_TYPES[file.fileType] || file.fileType;

        details.append(name, meta);
        info.append(icon, details);

        const actions = document.createElement("div");
        actions.className = "file-actions";

        if (file.downloadUrl) {
            const download = document.createElement("a");

            download.className = "btn btn-sm btn-outline-primary";
            download.href = file.downloadUrl;
            download.textContent = "Download";

            actions.appendChild(download);
        }

        const remove = document.createElement("button");

        remove.type = "button";
        remove.className = "btn btn-sm btn-outline-danger btn-delete-file";
        remove.textContent = "ลบ";

        actions.appendChild(remove);

        item.append(info, actions);

        return item;
    }

    function createUploadSlot(type) {
        const slot = document.createElement("div");

        slot.className = "upload-slot";
        slot.dataset.fileType = type;

        const trigger = document.createElement("label");
        trigger.className = "upload-trigger";

        const input = document.createElement("input");

        input.type = "file";
        input.className = "upload-input";
        input.dataset.fileType = type;
        input.accept = ALLOWED_EXTENSIONS.join(",");
        input.hidden = true;

        const triggerText = document.createElement("span");
        triggerText.textContent = "＋ เลือกไฟล์";

        trigger.append(input, triggerText);

        const hint = document.createElement("small");
        hint.className = "upload-hint";
        hint.textContent =
            "PDF, JPG, PNG, HEIC, HEIF (ไม่เกิน 10 MB)";

        slot.append(trigger, hint);

        return slot;
    }

    // ==================================================
    // RENDER FILE SLOT
    // ==================================================

    function renderFileSlot(card, type) {
        const slot = document.createElement("div");

        slot.className = "upload-slot";
        slot.dataset.fileType = type;

        const title = document.createElement("div");

        title.className = "upload-slot-title";
        title.textContent = FILE_TYPES[type];

        slot.appendChild(title);

        const file = getFileByType(card, type);

        if (file) {
            slot.appendChild(createFileItem(file));

            return slot;
        }

        const uploadSlot = createUploadSlot(type);

        slot.append(
            uploadSlot.querySelector(".upload-trigger"),
            uploadSlot.querySelector(".upload-hint")
        );

        return slot;
    }

    // ==================================================
    // RENDER NAME FILES
    // ==================================================

    function renderNameFiles(card) {
        const container = card.querySelector(".name-upload-container");
        if (!container) return;

        container.innerHTML = "";

        const requiredTypes = getRequiredFileTypes(card);

        const existingFiles = getCardFiles(card).filter(file =>
            NAME_FILE_TYPES.includes(file.fileType)
        );

        if (
            !NAME_FILE_TYPES.some(type =>
                requiredTypes.includes(type)
            ) &&
            existingFiles.length === 0
        ) {
            return;
        }

        const grid = document.createElement("div");
        grid.className = "upload-grid mt-2";

        NAME_FILE_TYPES.forEach(type => {
            grid.appendChild(renderFileSlot(card, type));
        });

        container.appendChild(grid);
    }

    // ==================================================
    // RENDER ADDRESS FILE
    // ==================================================

    function renderAddressFiles(card) {
        const container = card.querySelector(".address-upload-container");
        if (!container) return;

        container.innerHTML = "";

        const requiredTypes = getRequiredFileTypes(card);

        const existingFile = getFileByType(card, "ADDRESS");

        if (
            !requiredTypes.includes("ADDRESS") &&
            !existingFile
        ) {
            return;
        }

        container.appendChild(renderFileSlot(card, "ADDRESS"));
    }

    // ==================================================
    // RENDER FILES
    // ==================================================

    function renderFiles(card) {
        renderNameFiles(card);
        renderAddressFiles(card);

        const count = card.querySelector(".file-count");

        if (count) {
            count.textContent =
                `${getCardFiles(card).length} ไฟล์`;
        }
    }

    function renderAllFiles() {
        form.querySelectorAll(".person-card").forEach(card => {
            renderFiles(card);
        });
    }

    // ==================================================
    // VALIDATE SELECTED FILE
    // ==================================================

    function validateSelectedFile(input) {
        const file = input.files?.[0];

        if (!file) return false;

        const extension = getFileExtension(file.name);

        if (!ALLOWED_EXTENSIONS.includes(extension)) {
            alert(
                "รองรับเฉพาะ PDF, JPG, JPEG, PNG, HEIC และ HEIF"
            );

            input.value = "";
            return false;
        }

        if (file.size <= 0 || file.size > MAX_FILE_SIZE) {
            alert("ไฟล์ต้องมีขนาดมากกว่า 0 และไม่เกิน 10 MB");

            input.value = "";
            return false;
        }

        return true;
    }

    // ==================================================
    // ADD NEW FILE
    // ==================================================

    function addNewFile(input) {
        const file = input.files?.[0];
        if (!file) return;

        const card = input.closest(".person-card");
        if (!card) return;

        const metadata = getOwnerMetadata(card);
        const type = input.dataset.fileType;

        if (getFileByType(card, type)) {
            alert("เอกสารประเภทนี้มีไฟล์อยู่แล้ว");

            input.value = "";
            return;
        }

        allFiles.push({
            fileId: null,
            fileName: file.name,
            fileType: type,
            ownerType: metadata.OwnerType,
            ownerId: metadata.OwnerId,
            clientKey: metadata.ClientKey,
            downloadUrl: null,
            file
        });

        input.value = "";

        renderFiles(card);
    }

    // ==================================================
    // DELETE FILE
    // ==================================================

    function deleteFile(button) {
        const item = button.closest(".file-item");
        const card = button.closest(".person-card");

        if (!item || !card) return;

        const fileId = Number(item.dataset.fileId || 0);
        const fileType = item.dataset.fileType;

        const metadata = getOwnerMetadata(card);

        const file = allFiles.find(current =>
            current.fileType === fileType &&
            isSameOwner(current, metadata)
        );

        if (!file) return;

        if (fileId > 0) {
            deletedFileIds.add(fileId);
        }

        allFiles = allFiles.filter(current =>
            current !== file
        );

        renderFiles(card);
    }

    // ==================================================
    // LOAD ALL FILES
    // ==================================================

    async function getAllFiles() {
        const response = await fetch(
            `/AnnualReview/GetFiles?reviewId=${encodeURIComponent(reviewId)}`
        );

        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(
                result.message || "ไม่สามารถโหลดไฟล์ได้"
            );
        }

        allFiles = (result.data || []).map(item => ({
            fileId: Number(item.fileId),
            fileName: item.fileName,
            fileType: item.fileType,
            ownerType: item.ownerType,
            ownerId: Number(item.ownerId || 0),
            clientKey: item.clientKey || null,
            downloadUrl: item.downloadUrl,
            file: null
        }));

        renderAllFiles();
    }

    // ==================================================
    // AUTHORIZATION
    // ==================================================

    function addAuthorization() {
        if (!template || !authorizationList) return;

        const fragment = template.content.cloneNode(true);
        const card = fragment.querySelector(".person-card");

        if (!card) return;

        card.dataset.ownerType = "AUTH";
        card.dataset.ownerId = "0";

        card.dataset.clientKey =
            `new-auth-${++clientIndex}`;

        card.dataset.oldName = "";
        card.dataset.oldLastName = "";
        card.dataset.oldAddress = "{}";

        authorizationList.appendChild(fragment);

        const newCard = authorizationList.lastElementChild;

        renderFiles(newCard);
    }

    function removeAuthorization(button) {
        const card = button.closest(".person-card");
        if (!card) return;

        const metadata = getOwnerMetadata(card);
        const id = metadata.OwnerId;

        allFiles.forEach(file => {
            if (isSameOwner(file, metadata) && file.fileId) {
                deletedFileIds.add(Number(file.fileId));
            }
        });

        allFiles = allFiles.filter(file =>
            !isSameOwner(file, metadata)
        );

        if (id > 0) {
            removedAuthorizationIds.add(id);
        }

        card.remove();
    }

    // ==================================================
    // VALIDATE REQUIRED UPLOADS
    // ==================================================

    function validateRequiredUploads() {
        let valid = true;

        form.querySelectorAll(".person-card").forEach(card => {
            const requiredTypes = getRequiredFileTypes(card);

            requiredTypes.forEach(type => {
                const file = getFileByType(card, type);

                if (file?.file) return;

                valid = false;

                card.querySelector(
                    `.upload-slot[data-file-type="${type}"]`
                )?.classList.add("border-danger");
            });
        });

        if (!valid) {
            alert(
                "กรุณาแนบเอกสารใหม่ให้ครบถ้วน"
            );
        }

        return valid;
    }

    // ==================================================
    // CONVERT HEIC / HEIF TO JPEG
    // ==================================================

    async function convertImageToJpeg(file) {
        const extension = getFileExtension(file.name);

        if (![".heic", ".heif"].includes(extension)) {
            return file;
        }

        if (typeof window.heic2any !== "function") {
            throw new Error(
                "ไม่พบ Library heic2any กรุณาตรวจสอบการโหลด Library"
            );
        }

        try {
            const converted = await window.heic2any({
                blob: file,
                toType: "image/jpeg",
                quality: 0.85
            });

            const blob = Array.isArray(converted)
                ? converted[0]
                : converted;

            const fileName = file.name.replace(
                /\.(heic|heif)$/i,
                ".jpg"
            );

            const jpegFile = new File(
                [blob],
                fileName,
                {
                    type: "image/jpeg",
                    lastModified: Date.now()
                }
            );

            if (
                jpegFile.size <= 0 ||
                jpegFile.size > MAX_FILE_SIZE
            ) {
                throw new Error(
                    `ไฟล์ ${file.name} หลังแปลงเป็น JPEG มีขนาดเกิน 10 MB`
                );
            }

            return jpegFile;

        } catch (error) {
            throw new Error(
                `ไม่สามารถแปลง ${file.name} ได้: ${error.message}`
            );
        }
    }

    // ==================================================
    // COLLECT UPLOADS
    // ==================================================

    async function collectUploads() {
        const uploads = [];
        const files = [];

        for (const card of form.querySelectorAll(".person-card")) {
            const metadata = getOwnerMetadata(card);
            const requiredTypes = getRequiredFileTypes(card);

            const ownerFiles = allFiles.filter(file =>
                file.file &&
                isSameOwner(file, metadata) &&
                requiredTypes.includes(file.fileType)
            );

            for (const file of ownerFiles) {
                const uploadFile = await convertImageToJpeg(file.file);

                uploads.push({
                    FileIndex: files.length,
                    OwnerType: file.ownerType,
                    AuthorizationId:
                        file.ownerType === "AUTH"
                            ? file.ownerId || null
                            : null,
                    ClientKey: file.clientKey,
                    FileType: file.fileType,
                    FileName: uploadFile.name,
                    ContentType: uploadFile.type
                });

                files.push(uploadFile);
            }
        }

        return { uploads, files };
    }

    // ==================================================
    // COLLECT PAYLOAD
    // ==================================================

    async function collectPayload() {
        const cards = Array.from(
            form.querySelectorAll(".person-card")
        );

        const ownerCard = cards.find(card =>
            card.dataset.ownerType === "OWNER"
        );

        if (!ownerCard) {
            throw new Error("ไม่พบข้อมูลเจ้าของ");
        }

        const authCards = cards.filter(card =>
            card.dataset.ownerType === "AUTH"
        );

        const authorizations = authCards.map(card => {
            const id = Number(card.dataset.ownerId || 0);

            return {
                ...getPerson(card),
                AuthorizationId: id > 0 ? id : null,
                ClientKey: card.dataset.clientKey || null
            };
        });

        const { uploads, files } = await collectUploads();

        return {
            payload: {
                ReviewId: reviewId,
                Owner: getPerson(ownerCard),
                Authorizations: authorizations,
                RemovedAuthorizationIds:
                    Array.from(removedAuthorizationIds),
                DeletedFileIds:
                    Array.from(deletedFileIds),
                Uploads: uploads
            },
            files
        };
    }

    // ==================================================
    // SAVE
    // ==================================================

    async function save() {
        if (isSaving) return;

        if (!validateRequiredUploads()) return;

        const button = document.getElementById("btnSave");
        if (!button) return;

        const token = form.querySelector(
            'input[name="__RequestVerificationToken"]'
        )?.value;

        if (!token) {
            alert("ไม่พบ Anti-forgery Token");
            return;
        }

        const originalText = button.textContent;

        isSaving = true;
        button.disabled = true;
        button.textContent = "กำลังเตรียมไฟล์...";

        try {
            const collected = await collectPayload();

            const { payload, files } = collected;

            const formData = new FormData();

            formData.append(
                "payload",
                JSON.stringify(payload)
            );

            files.forEach(file => {
                formData.append("files", file, file.name);
            });

            button.textContent = "กำลังบันทึก...";

            const response = await fetch(
                "/AnnualReview/Save",
                {
                    method: "POST",
                    headers: {
                        RequestVerificationToken: token
                    },
                    body: formData
                }
            );

            const result = await response.json();

            if (!response.ok || !result.success) {
                throw new Error(
                    result.message || "บันทึกข้อมูลไม่สำเร็จ"
                );
            }

            alert(
                result.message || "บันทึกข้อมูลเรียบร้อยแล้ว"
            );

            window.location.reload();

        } catch (error) {
            console.error(error);

            alert(
                error.message || "เกิดข้อผิดพลาดในการบันทึก"
            );

        } finally {
            isSaving = false;
            button.disabled = false;
            button.textContent = originalText;
        }
    }

    // ==================================================
    // EVENTS: BLUR
    // ==================================================

    form.addEventListener("focusout", event => {
        const card = event.target.closest(".person-card");
        if (!card) return;

        if (
            event.target.matches(
                ".person-firstname, .person-lastname, .address-field"
            )
        ) {
            checkCardChanges(card);
        }
    });

    // ==================================================
    // EVENTS: CHANGE
    // ==================================================

    form.addEventListener("change", event => {
        const target = event.target;

        if (
            target.matches(
                ".person-firstname, .person-lastname, .address-field"
            )
        ) {
            const card = target.closest(".person-card");

            if (card) checkCardChanges(card);

            return;
        }

        if (!target.matches(".upload-input")) return;

        if (!validateSelectedFile(target)) return;

        addNewFile(target);
    });

    // ==================================================
    // EVENTS: CLICK
    // ==================================================

    form.addEventListener("click", event => {
        const deleteButton = event.target.closest(
            ".btn-delete-file"
        );

        const removeAuthorizationButton = event.target.closest(
            ".btn-remove-authorization"
        );

        if (deleteButton) {
            deleteFile(deleteButton);
            return;
        }

        if (removeAuthorizationButton) {
            removeAuthorization(removeAuthorizationButton);
        }
    });

    // ==================================================
    // BUTTON EVENTS
    // ==================================================

    document.getElementById("btnAddAuthorization")
        ?.addEventListener("click", addAuthorization);

    document.getElementById("btnSave")
        ?.addEventListener("click", save);

    // ==================================================
    // INITIALIZE
    // ==================================================

    form.querySelectorAll(".person-card").forEach(card => {
        initializeCard(card);
    });

    getAllFiles().then(() => {
        form.querySelectorAll(".person-card").forEach(card => {
            card._oldFiles = allFiles.filter(file =>
                file.fileId > 0 &&
                isSameOwner(file, getOwnerMetadata(card))
            );
        });
    }).catch(error => {
        console.error(error);
        alert(error.message);
    });

})();
