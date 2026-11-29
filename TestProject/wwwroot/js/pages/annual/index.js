
(() => {
    "use strict";

    const form = document.getElementById("annualReviewForm");
    const authorizationList = document.getElementById("authorizationList");
    const template = document.getElementById("authorizationTemplate");
    const btnSave = document.getElementById("btnSave");

    const deletedFileIds = new Set();
    const removedAuthorizationIds = new Set();

    let clientIndex = 0;
    let isSaving = false;

    const MAX_FILE_SIZE = 10 * 1024 * 1024;
    const ALLOWED_EXTENSIONS = [".pdf", ".jpg", ".jpeg", ".png"];

    const normalize = value =>
        (value || "").trim().toLowerCase();

    const getValue = (card, selector) =>
        card.querySelector(selector)?.value || "";

    // ------------------------------------------
    // Person
    // ------------------------------------------

    function getAddress(card) {
        const result = {};

        card.querySelectorAll(".address-field").forEach(input => {
            result[input.dataset.field] = input.value.trim();
        });

        return result;
    }

    function getPerson(card) {
        return {
            FirstName: getValue(card, ".person-firstname").trim(),
            LastName: getValue(card, ".person-lastname").trim(),
            ...getAddress(card)
        };
    }

    function hasChanged(oldValue, newValue) {
        return normalize(oldValue) !== normalize(newValue);
    }

    function getChangeStatus(card) {
        const oldName = card.dataset.oldName || "";
        const oldLastName = card.dataset.oldLastName || "";

        const oldAddress = JSON.parse(
            card.dataset.oldAddress || "{}"
        );

        const current = getPerson(card);

        const nameChanged =
            hasChanged(oldName, current.FirstName) ||
            hasChanged(oldLastName, current.LastName);

        const addressChanged = Object.keys(current)
            .filter(key =>
                key !== "FirstName" &&
                key !== "LastName"
            )
            .some(key =>
                hasChanged(oldAddress[key], current[key])
            );

        return {
            nameChanged,
            addressChanged
        };
    }

    // ------------------------------------------
    // Upload UI
    // ------------------------------------------

    function renderUploadArea(card) {
        const container = card.querySelector(".upload-container");

        if (!container) return;

        const { nameChanged, addressChanged } =
            getChangeStatus(card);

        syncUploadGroup(
            container,
            "NAME",
            nameChanged,
            "เอกสารเปลี่ยนชื่อและนามสกุล",
            ["NAME_1", "NAME_2", "NAME_3"]
        );

        syncUploadGroup(
            container,
            "ADDRESS",
            addressChanged,
            "เอกสารเปลี่ยนที่อยู่",
            ["ADDRESS"]
        );
    }

    function syncUploadGroup(
        container,
        groupKey,
        required,
        title,
        types
    ) {
        const existing = container.querySelector(
            `[data-upload-group="${groupKey}"]`
        );

        // ไม่ต้องสร้างใหม่ถ้ามีกลุ่มอยู่แล้ว
        // เพื่อป้องกันไฟล์ที่เลือกไว้สูญหาย
        if (required && existing) return;

        // ไม่ต้องแสดงกลุ่มที่ไม่จำเป็น
        if (!required && existing) {
            existing.remove();
            return;
        }

        if (!required) return;

        container.appendChild(
            createUploadGroup(groupKey, title, types)
        );
    }

    function createUploadGroup(groupKey, title, types) {
        const group = document.createElement("div");

        group.className = "border rounded p-3 mb-3";
        group.dataset.uploadGroup = groupKey;

        const heading = document.createElement("h6");
        heading.textContent = title;

        group.appendChild(heading);

        types.forEach(type => {
            const wrapper = document.createElement("div");
            wrapper.className = "mb-3";

            const label = document.createElement("label");
            label.className = "form-label";
            label.textContent = getFileTypeName(type);

            const input = document.createElement("input");

            input.type = "file";
            input.className = "form-control upload-input";
            input.dataset.fileType = type;
            input.accept = ALLOWED_EXTENSIONS.join(",");

            const preview = document.createElement("div");
            preview.className = "selected-file mt-2";

            input.addEventListener("change", () => {
                addSelectedFile(input, wrapper);
            });

            wrapper.append(label, input, preview);
            group.appendChild(wrapper);
        });

        return group;
    }

    function getFileTypeName(type) {
        const names = {
            NAME_1: "เอกสารเปลี่ยนชื่อ 1",
            NAME_2: "เอกสารเปลี่ยนชื่อ 2",
            NAME_3: "เอกสารเปลี่ยนชื่อ 3",
            ADDRESS: "เอกสารเปลี่ยนที่อยู่"
        };

        return names[type] || type;
    }

    // ------------------------------------------
    // File Preview
    // ------------------------------------------

    function addSelectedFile(input, wrapper) {
        const file = input.files[0];

        const preview = wrapper.querySelector(".selected-file");

        preview.innerHTML = "";

        if (!file) return;

        const extension =
            "." + file.name.split(".").pop().toLowerCase();

        if (!ALLOWED_EXTENSIONS.includes(extension)) {
            alert("รองรับเฉพาะ PDF, JPG, JPEG และ PNG");

            input.value = "";
            return;
        }

        if (file.size > MAX_FILE_SIZE) {
            alert("ไฟล์ต้องมีขนาดไม่เกิน 10 MB");

            input.value = "";
            return;
        }

        const item = document.createElement("div");

        item.className =
            "border rounded p-2 d-flex justify-content-between align-items-center";

        const name = document.createElement("span");

        name.textContent =
            `${getFileIcon(file.name)} ${file.name}`;

        const remove = document.createElement("button");

        remove.type = "button";
        remove.className = "btn btn-sm btn-outline-danger";
        remove.textContent = "ลบ";

        remove.addEventListener("click", () => {
            input.value = "";
            preview.innerHTML = "";
        });

        item.append(name, remove);

        preview.appendChild(item);
    }

    function getFileIcon(fileName) {
        const extension =
            fileName.split(".").pop().toLowerCase();

        if (extension === "pdf") return "📕";

        if (["jpg", "jpeg", "png"].includes(extension)) {
            return "🖼️";
        }

        return "📄";
    }

    // ------------------------------------------
    // Owner Metadata
    // ------------------------------------------

    function getOwnerMetadata(card) {
        const ownerType = card.dataset.ownerType;

        if (ownerType === "OWNER") {
            return {
                OwnerType: "OWNER",
                AuthorizationId: null,
                ClientKey: null
            };
        }

        const ownerId = Number(card.dataset.ownerId);

        if (ownerId > 0) {
            return {
                OwnerType: "AUTH",
                AuthorizationId: ownerId,
                ClientKey: null
            };
        }

        return {
            OwnerType: "AUTH",
            AuthorizationId: null,
            ClientKey: card.dataset.clientKey
        };
    }

    // ------------------------------------------
    // Collect All Files From DOM
    // ------------------------------------------

    function collectUploads() {
        const uploads = [];
        const files = [];

        const inputs = form.querySelectorAll(
            "input.upload-input[type='file']"
        );

        inputs.forEach(input => {
            const file = input.files[0];

            if (!file) return;

            const card = input.closest(".person-card");

            if (!card) return;

            const metadata = getOwnerMetadata(card);

            uploads.push({
                FileIndex: files.length,
                OwnerType: metadata.OwnerType,
                AuthorizationId: metadata.AuthorizationId,
                ClientKey: metadata.ClientKey,
                FileType: input.dataset.fileType
            });

            files.push(file);
        });

        return {
            uploads,
            files
        };
    }

    // ------------------------------------------
    // Validate Uploads
    // ------------------------------------------

    function validateUploads() {
        const cards = form.querySelectorAll(".person-card");

        for (const card of cards) {
            const { nameChanged, addressChanged } =
                getChangeStatus(card);

            if (nameChanged) {
                const requiredTypes = [
                    "NAME_1",
                    "NAME_2",
                    "NAME_3"
                ];

                for (const type of requiredTypes) {
                    const input = card.querySelector(
                        `input[data-file-type="${type}"]`
                    );

                    if (!input?.files.length) {
                        alert(
                            `กรุณาแนบ ${getFileTypeName(type)}`
                        );

                        input?.focus();

                        return false;
                    }
                }
            }

            if (addressChanged) {
                const input = card.querySelector(
                    'input[data-file-type="ADDRESS"]'
                );

                if (!input?.files.length) {
                    alert("กรุณาแนบเอกสารเปลี่ยนที่อยู่");

                    input?.focus();

                    return false;
                }
            }
        }

        return true;
    }

    // ------------------------------------------
    // Deleted Files
    // ------------------------------------------

    function collectDeletedFiles() {
        return Array.from(deletedFileIds);
    }

    function collectRemovedAuthorizations() {
        return Array.from(removedAuthorizationIds);
    }

    // ------------------------------------------
    // Collect Payload
    // ------------------------------------------

    function collectPayload() {
        const cards = Array.from(
            form.querySelectorAll(".person-card")
        );

        const ownerCard = cards.find(
            card => card.dataset.ownerType === "OWNER"
        );

        if (!ownerCard) {
            throw new Error("ไม่พบข้อมูลเจ้าของข้อมูล");
        }

        const authCards = cards.filter(
            card => card.dataset.ownerType === "AUTH"
        );

        const authorizations = authCards.map(card => {
            const person = getPerson(card);

            const id = Number(card.dataset.ownerId);

            return {
                ...person,
                AuthorizationId: id > 0 ? id : null,
                ClientKey: card.dataset.clientKey || null
            };
        });

        const { uploads, files } = collectUploads();

        return {
            payload: {
                ReviewId: Number(
                    document.getElementById("reviewId").value
                ),

                Owner: getPerson(ownerCard),

                Authorizations: authorizations,

                RemovedAuthorizationIds:
                    collectRemovedAuthorizations(),

                DeletedFileIds:
                    collectDeletedFiles(),

                Uploads: uploads
            },

            files
        };
    }

    // ------------------------------------------
    // Save
    // ------------------------------------------

    async function save() {
        if (isSaving) return;

        try {
            if (!validateUploads()) return;

            const { payload, files } = collectPayload();

            console.log("payload", payload)
            console.log("files", files)

            return false

            const formData = new FormData();

            formData.append(
                "payload",
                JSON.stringify(payload)
            );

            files.forEach(file => {
                formData.append("files", file);
            });

            const token = form.querySelector(
                'input[name="__RequestVerificationToken"]'
            )?.value;

            if (!token) {
                throw new Error("ไม่พบ AntiForgeryToken");
            }

            isSaving = true;

            btnSave.disabled = true;
            btnSave.textContent = "กำลังบันทึก...";

            const response = await fetch(
                "/AnnualReview/Save",
                {
                    method: "POST",

                    headers: {
                        "RequestVerificationToken": token
                    },

                    body: formData
                }
            );

            const result = await response.json();

            if (!response.ok) {
                throw new Error(
                    result.message || "บันทึกข้อมูลไม่สำเร็จ"
                );
            }

            alert(result.message || "บันทึกข้อมูลสำเร็จ");

            window.location.reload();

        } catch (error) {
            alert(error.message || "เกิดข้อผิดพลาด");

        } finally {
            isSaving = false;

            btnSave.disabled = false;
            btnSave.textContent = "บันทึกข้อมูล";
        }
    }

    // ------------------------------------------
    // Add Authorization
    // ------------------------------------------

    function addAuthorization() {
        const fragment = template.content.cloneNode(true);

        const card = fragment.querySelector(".person-card");

        const clientKey = `new-auth-${++clientIndex}`;

        card.dataset.clientKey = clientKey;
        card.dataset.oldName = "";
        card.dataset.oldLastName = "";
        card.dataset.oldAddress = "{}";

        authorizationList.appendChild(fragment);

        renderUploadArea(
            authorizationList.lastElementChild
        );
    }

    // ------------------------------------------
    // Remove Authorization
    // ------------------------------------------

    function removeAuthorization(button) {
        const card = button.closest(".person-card");

        if (!card) return;

        const id = Number(card.dataset.ownerId);

        if (id > 0) {
            removedAuthorizationIds.add(id);
        }

        card.remove();
    }

    // ------------------------------------------
    // Delete Existing File
    // ------------------------------------------

    function deleteExistingFile(button) {
        const item = button.closest(".file-item");

        if (!item) return;

        const fileId = Number(item.dataset.fileId);

        if (fileId > 0) {
            deletedFileIds.add(fileId);
        }

        item.remove();
    }

    // ------------------------------------------
    // Initialize Cards
    // ------------------------------------------

    function initializeCard(card) {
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

    function initializeCards() {
        form.querySelectorAll(".person-card").forEach(card => {
            initializeCard(card);
        });
    }

    // ------------------------------------------
    // Event Delegation
    // ------------------------------------------

    form.addEventListener("input", event => {
        const card = event.target.closest(".person-card");

        if (!card) return;

        if (
            event.target.matches(
                ".person-firstname, .person-lastname, .address-field"
            )
        ) {
            renderUploadArea(card);
        }
    });

    form.addEventListener("change", event => {
        const card = event.target.closest(".person-card");

        if (!card) return;

        if (event.target.matches(".address-field")) {
            renderUploadArea(card);
        }
    });

    form.addEventListener("click", event => {
        const deleteButton = event.target.closest(
            ".btn-delete-file"
        );

        if (deleteButton) {
            deleteExistingFile(deleteButton);
            return;
        }

        const removeButton = event.target.closest(
            ".btn-remove-authorization"
        );

        if (removeButton) {
            removeAuthorization(removeButton);
        }
    });

    // ------------------------------------------
    // Initialize Events
    // ------------------------------------------

    document.getElementById("btnAddAuthorization")
        .addEventListener("click", addAuthorization);

    btnSave.addEventListener("click", save);

    initializeCards();

})();
    