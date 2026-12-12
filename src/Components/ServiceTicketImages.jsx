/** @format */

import React, { useState } from "react";
import JSZip from "jszip";
import { useDispatch, useSelector } from "react-redux";
import useModulePermissions from "../hooks/useModulePermissions";
import { PERMISSION_MODULES } from "../constants/permissionConstants";

import Swal from "sweetalert2";
import heic2any from "heic2any";
import {
  MdAddPhotoAlternate,
  MdDelete,
  MdDownload,
  MdImage,
  MdVideoLibrary,
  MdCloudUpload,
  MdClose,
  MdPerson,
  MdCalendarToday,
} from "react-icons/md";

import { FaSpinner } from "react-icons/fa";

import {
  uploadServiceTicketImages,
  deleteServiceFiles,
  getServiceTicketDetails,
} from "../actions/serviceTicket";

import { toast } from "react-toastify";

import { S3_BASE_URL } from "../config";

import ImageModal from "./ImageModal";
import ImagePreview from "./ImagePreview";
import { convertHeicToJpg } from "../utils/imageUtils";

const ServiceTicketImages = ({
  images,
  serviceTicketId,
  permissionModule = PERMISSION_MODULES.SERVICE_TICKETS,
}) => {
  const dispatch = useDispatch();

  const { user_id, user_type } = useSelector((state) => state.user.user);
  const { access } = useSelector((state) => state.user);

const {
  canRead,
  canAddAttachment,
  canDeleteAttachment,
} = useModulePermissions(permissionModule);

  const { loadingAssignImage } = useSelector((state) => state.serviceTicket);

  const [isModalOpen, setIsModalOpen] = useState(false);

  const [selectedFiles, setSelectedFiles] = useState([]);

  const [selectedImageUrl, setSelectedImageUrl] = useState(null);
  const [downloadingAll, setDownloadingAll] = useState(false);
  // =========================
  // PERMISSIONS
  // =========================

 const canManageImages = canAddAttachment;

  if (!canRead) {
    return null;
  }

  // =========================
  // MODAL
  // =========================

  const handleOpenModal = () => setIsModalOpen(true);

  const handleCloseModal = () => {
    setIsModalOpen(false);
    setSelectedFiles([]);
  };

  // =========================
  // FILE CHANGE
  // =========================

const handleFileChange = (e) => {
  const files = Array.from(e.target.files);

  setSelectedFiles((prev) => [
    ...prev,
    ...files.filter(
      (file) =>
        !prev.some(
          (existing) =>
            existing.name === file.name &&
            existing.size === file.size
        )
    ),
  ]);
};

  // =========================
  // FILE TYPE
  // =========================

  const isVideo = (fileName) => /\.(mp4|mov|avi|webm|mkv)$/i.test(fileName);
 const isPdf = (fileName = "") =>
  /\.pdf$/i.test(fileName);
  // =========================
  // UPLOAD
  // =========================

  const handleUpload = async () => {
    if (selectedFiles.length === 0) {
      toast.error("Please select at least one file.");

      return;
    }

    const maxFileSize = 150 * 1024 * 1024;

    const oversizedFiles = selectedFiles.filter(
      (file) => file.size > maxFileSize,
    );

    if (oversizedFiles.length > 0) {
      toast.warning("One or more files exceed the 150 MB limit.");

      return;
    }

    const isVideoFile = selectedFiles.some((file) =>
      file.type.startsWith("video/"),
    );

    const isImage = selectedFiles.some((file) =>
      file.type.startsWith("image/"),
    );
    const processedFiles = await Promise.all(
      selectedFiles.map(async (file) => {
        return await convertHeicToJpg(file);
      })
    );

    dispatch(uploadServiceTicketImages(serviceTicketId, processedFiles))
      .then((data) => {
        if (data?.code === "ST201") {
          if (isVideoFile) {
            toast.success("Video uploaded successfully.");
          } else if (isImage) {
            toast.success("Image uploaded successfully.");
          } else {
            toast.success("Files uploaded successfully.");
          }

          dispatch(getServiceTicketDetails(serviceTicketId));

          handleCloseModal();
        } else {
          toast.error("Upload failed. Please try again.");
        }
      })
      .catch((error) => {
        console.error(error);

        toast.error("Failed to upload files.");
      });
  };

  // =========================
  // DELETE
  // =========================

  const handleDelete = (fileId) => {
    Swal.fire({
      title: "Are you sure?",
      text: "Do you really want to delete this file?",
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: "#ef4444",
      cancelButtonColor: "#6366f1",
      confirmButtonText: "Yes, delete it!",
    }).then((result) => {
      if (result.isConfirmed) {
        dispatch(deleteServiceFiles(fileId))
          .then((res) => {
            if (res?.code === "ST203") {
              toast.success("File deleted successfully.");

              dispatch(getServiceTicketDetails(serviceTicketId));
            } else {
              toast.error("Failed to delete file.");
            }
          })
          .catch((err) => {
            console.error(err);

            toast.error("Something went wrong.");
          });
      }
    });
  };

// =========================
// DOWNLOAD
// =========================

const handleDownload = (url, filename) => {
  const link = document.createElement("a");
  link.href = url;
  link.download = filename || "attachment";
  link.click();
};

const handleDownloadAll = async () => {
  if (!images || images.length === 0) {
    toast.info("No attachments available to download.");
    return;
  }

  try {
    setDownloadingAll(true);

    const zip = new JSZip();
    let successfulDownloads = 0;

    for (let index = 0; index < images.length; index++) {
      const image = images[index];

      const fileUrl = `${S3_BASE_URL}/${image?.attachment_url}`;

      try {
        const response = await fetch(fileUrl);

        if (!response.ok) {
          throw new Error(`Failed with status ${response.status}`);
        }

        const blob = await response.blob();

        const originalPath = image?.attachment_url || "";

        const originalName =
          originalPath.split("/").pop() ||
          `attachment-${index + 1}`;

        zip.file(originalName, blob);

        successfulDownloads++;
      } catch (error) {
        console.error(
          `Failed to download attachment ${index + 1}:`,
          error
        );
      }
    }

    if (successfulDownloads === 0) {
      toast.error(
        "Unable to download attachments. Please check S3 access."
      );
      return;
    }

    const zipBlob = await zip.generateAsync({
      type: "blob",
      compression: "STORE",
    });

    const downloadUrl = window.URL.createObjectURL(zipBlob);

    const link = document.createElement("a");
    link.href = downloadUrl;
    link.download = `service-ticket-${serviceTicketId}-attachments.zip`;

    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    window.URL.revokeObjectURL(downloadUrl);

    if (successfulDownloads < images.length) {
      toast.warning(
        `${successfulDownloads} of ${images.length} attachments were downloaded.`
      );
    } else {
      toast.success("All attachments downloaded successfully.");
    }
  } catch (error) {
    console.error("Error creating attachments ZIP:", error);
    toast.error("Failed to download attachments.");
  } finally {
    setDownloadingAll(false);
  }
};
  // =========================
  // IMAGE MODAL
  // =========================

  const handleImageClick = (imageUrl) => {
    setSelectedImageUrl(imageUrl);
  };

  const closeImageModal = () => {
    setSelectedImageUrl(null);
  };
const getFileType = (fileName = "") => {
  const lower = fileName.toLowerCase();

  if (/\.(jpg|jpeg|png|gif|webp|bmp|svg)$/i.test(lower)) {
    return "image";
  }

  if (/\.(mp4|mov|avi|webm|mkv)$/i.test(lower)) {
    return "video";
  }

  if (/\.pdf$/i.test(lower)) {
    return "pdf";
  }

  return "attachment";
};

    const formatDate = (date) => {
      return new Date(date)
        .toLocaleDateString("en-US", {
          timeZone: "America/New_York",
                          year: "numeric",
                          month: "2-digit",
                          day: "2-digit",
                          hour: "2-digit",
                          minute: "2-digit",
                          second: "2-digit",
                          hour12: true,
        })
        .replaceAll("/", "-");
    };
  return (
    <>
      <div
        className="
          bg-white
          rounded-[24px]
          border
          border-gray-100
          shadow-sm
          overflow-hidden
          mt-5
        "
      >
        {/* TOP BORDER */}
        <div className="h-1 bg-gradient-to-r from-[#1E1B4B] via-[#312E81] to-[#4338CA]" />

        <div className="p-5">
          {/* HEADER */}
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 mb-6">
            <div className="flex items-center gap-3">
              <div
                className="
                  w-12
                  h-12
                  rounded-2xl
                  bg-indigo-100
                  text-indigo-600
                  flex
                  items-center
                  justify-center
                "
              >
                <MdImage className="text-2xl" />
              </div>

              <div>
                <h2 className="text-lg font-semibold text-[#1E1B4B]">
                  Service Ticket Attachments
                </h2>

                <p className="text-sm text-gray-500 mt-1">
                  Manage ticket images, videos, PDFs and attachments
                </p>
              </div>
            </div>

          {/* HEADER ACTIONS */}
          <div className="flex items-center gap-3">
            {images?.length > 0 && (
              <button
                onClick={handleDownloadAll}
                disabled={downloadingAll}
                className="
                  flex
                  items-center
                  justify-center
                  gap-2
                  px-5
                  py-3
                  rounded-2xl
                  bg-blue-50
                  text-blue-600
                  border
                  border-blue-100
                  text-sm
                  font-semibold
                  hover:bg-blue-100
                  transition-all
                  disabled:opacity-60
                  disabled:cursor-not-allowed
                "
              >
                <MdDownload className="text-lg" />

                {downloadingAll ? "Downloading..." : "Download All"}
              </button>
            )}

            {canManageImages && (
              <button
                className="
                  flex
                  items-center
                  justify-center
                  gap-2
                  px-5
                  py-3
                  rounded-2xl
                  bg-gradient-to-r
                  from-[#312E81]
                  via-[#4338CA]
                  to-[#6366F1]
                  text-white
                  text-sm
                  font-semibold
                  shadow-sm
                  hover:shadow-md
                  transition-all
                "
                onClick={handleOpenModal}
              >
                <MdAddPhotoAlternate className="text-lg" />
                Add Images/Videos
              </button>
            )}
          </div>
          </div>

          {/* EMPTY STATE */}
          {images?.length === 0 ? (
            <div className="py-14 flex flex-col items-center justify-center text-center">
              <div
                className="
                  w-20
                  h-20
                  rounded-full
                  bg-gray-100
                  flex
                  items-center
                  justify-center
                  mb-4
                "
              >
                <MdImage className="text-4xl text-gray-400" />
              </div>

              <h3 className="text-base font-semibold text-[#1E1B4B]">
                No Media Uploaded
              </h3>

              <p className="text-sm text-gray-500 mt-2">
                Images and videos uploaded for this ticket will appear here.
              </p>
            </div>
          ) : (
            <div
              className="
                  overflow-x-auto
                  border
                  border-gray-100
                  rounded-2xl
                "
            >
              <table className="w-full min-w-[900px]">
                <thead>
                  <tr className="bg-gray-50 border-b border-gray-100">
                    <th
                      className="
              px-4
              py-3
              text-left
              text-xs
              font-bold
              text-gray-600
              uppercase
              whitespace-nowrap
            "
                    >
                      Preview
                    </th>

                    <th
                      className="
                          px-4
                          py-3
                          text-left
                          text-xs
                          font-bold
                          text-gray-600
                          uppercase
                          whitespace-nowrap
                        "
                    >
                      File Type
                    </th>

                    <th
                      className="
                        px-4
                        py-3
                        text-left
                        text-xs
                        font-bold
                        text-gray-600
                        uppercase
                        whitespace-nowrap
                      "
                    >
                      Uploaded By
                    </th>

                    <th
                      className="
                        px-4
                        py-3
                        text-left
                        text-xs
                        font-bold
                        text-gray-600
                        uppercase
                        whitespace-nowrap
                      "
                    >
                      Date
                    </th>

                    <th
                      className="
                        px-4
                        py-3
                        text-left
                        text-xs
                        font-bold
                        text-gray-600
                        uppercase
                        whitespace-nowrap
                      "
                    >
                      Actions
                    </th>
                  </tr>
                </thead>

                <tbody>
                  {images?.map((image, index) => {
                    const fileUrl = `${S3_BASE_URL}/${image?.attachment_url}`;

                    // const fileType = getFileType(image?.attachment_url);
                    const fileType = isVideo(image?.attachment_url)
                    ? "video"
                    : isPdf(image?.attachment_url)
                    ? "pdf"
                    : "image";
                    return (
                      <tr
                        key={index}
                        className="
                          border-b
                          border-gray-100
                          hover:bg-gray-50
                          transition-all
                        "
                      >
                        {/* PREVIEW */}
                        <td className="px-4 py-3">
                          <div
                            className="
                              w-24
                              h-20
                              rounded-xl
                              overflow-hidden
                              bg-gray-100
                              border
                              border-gray-200
                              cursor-pointer
                              flex
                              items-center
                              justify-center
                            "
                            onClick={() => {
                              if (fileType === "image") {
                                handleImageClick(fileUrl);
                              } else {
                                window.open(fileUrl, "_blank");
                              }
                            }}
                          >
                            {fileType === "image" && (
                        <ImagePreview
                          fileUrl={fileUrl}
                          onClick={handleImageClick}
                        />
                            )}

                            {fileType === "video" && (
                              <video
                                src={fileUrl}
                                className="w-full h-full object-cover"
                              />
                            )}

                            {fileType === "pdf" && (
                              <div className="text-center">
                                <div className="text-red-600 font-bold text-lg">PDF</div>
                              </div>
                            )}

                            {fileType === "attachment" && (
                              <div className="text-center text-xs font-medium text-gray-600">
                                FILE
                              </div>
                            )}
                          </div>
                        </td>

                        {/* TYPE */}
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div
                            className={`
                            inline-flex
                            items-center
                            gap-2
                            px-3
                            py-1.5
                            rounded-full
                            text-xs
                            font-semibold
                            ${
                              fileType === "video"
                              ? "bg-purple-100 text-purple-700"
                              : fileType === "pdf"
                              ? "bg-red-100 text-red-700"
                              : fileType === "attachment"
                              ? "bg-gray-100 text-gray-700"
                              : "bg-indigo-100 text-indigo-700"
                            }
                          `}
                          >
                            <>
                          {fileType === "image" && (
                            <>
                              <MdImage className="text-sm" />
                              Image
                            </>
                          )}

                            {fileType === "video" && (
                              <>
                                <MdVideoLibrary className="text-sm" />
                                Video
                              </>
                            )}

                            {fileType === "pdf" && (
                              <>
                                <MdCloudUpload className="text-sm" />
                                PDF
                              </>
                            )}

                            {fileType === "attachment" && (
                              <>
                                <MdCloudUpload className="text-sm" />
                                Attachment
                              </>
                            )}
                          </>
                          </div>
                        </td>

                        {/* USER */}
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="flex items-center gap-3">
                            <div>
                              <p className="text-sm font-semibold text-[#1E1B4B]">
                                {image?.user_name || "NA"}
                              </p>
                            </div>
                          </div>
                        </td>
                        {/* Date */}
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="flex items-center gap-3">
                            <MdCalendarToday className="text-sm" />
                            <div>
                              <p className="text-sm font-semibold text-[#1E1B4B]">
                                
                                {formatDate(image?.created_at) || "NA"}
                              </p>
                            </div>
                          </div>
                        </td>
                        {/* ACTIONS */}
                        <td className="px-4 py-3 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            {/* DOWNLOAD */}
                            <button
                              onClick={() =>
                                handleDownload(
                                  fileUrl,
                                  `attachment-${index + 1}`,
                                )
                              }
                              className="
                      w-10
                      h-10
                      rounded-xl
                      bg-blue-50
                      text-blue-600
                      flex
                      items-center
                      justify-center
                      hover:bg-blue-100
                      transition-all
                    "
                            >
                              <MdDownload className="text-lg" />
                            </button>

                            {/* DELETE */}
                            {(
                              access.includes(user_type) ||
                              canDeleteAttachment ||
                              (canManageImages && image?.by_user_id === user_id)
                            ) && (
                                <button
                                  onClick={() =>
                                    handleDelete(image?.attachment_id)
                                  }
                                  className="
                          w-10
                          h-10
                          rounded-xl
                          bg-red-50
                          text-red-600
                          flex
                          items-center
                          justify-center
                          hover:bg-red-100
                          transition-all
                        "
                                >
                                  <MdDelete className="text-lg" />
                                </button>
                              )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* UPLOAD MODAL */}
      {isModalOpen && (
        <div
          className="
            fixed
            inset-0
            bg-black/50
            flex
            items-center
            justify-center
            z-50
            p-4
          "
        >
          <div
            className="
              bg-white
              rounded-[28px]
              shadow-2xl
              w-full
              max-w-2xl
              overflow-hidden
            "
          >
            {/* TOP BORDER */}
            <div className="h-1 bg-gradient-to-r from-[#1E1B4B] via-[#312E81] to-[#4338CA]" />

            <div className="p-6">
              {/* HEADER */}
              <div className="flex items-start justify-between mb-6">
                <div className="flex items-center gap-3">
                  <div
                    className="
                      w-12
                      h-12
                      rounded-2xl
                      bg-indigo-100
                      text-indigo-600
                      flex
                      items-center
                      justify-center
                    "
                  >
                    <MdCloudUpload className="text-2xl" />
                  </div>

                  <div>
                    <h2 className="text-xl font-bold text-[#1E1B4B]">
                      Upload Files
                    </h2>

                    <p className="text-sm text-gray-500 mt-1">
                      Upload images or videos for this service ticket
                    </p>
                  </div>
                </div>

                <button
                  onClick={handleCloseModal}
                  className="
                    w-10
                    h-10
                    rounded-xl
                    bg-gray-100
                    text-gray-500
                    flex
                    items-center
                    justify-center
                    hover:bg-gray-200
                    transition-all
                  "
                >
                  <MdClose className="text-xl" />
                </button>
              </div>

              {/* DRAG & DROP + BROWSE */}
              <div
                className="
                  border-2
                  border-dashed
                  border-indigo-200
                  rounded-2xl
                  bg-indigo-50/40
                  hover:border-indigo-400
                  hover:bg-indigo-50
                  transition-all
                  duration-300
                  p-8
                  text-center
                "
                onDragOver={(e) => {
                  e.preventDefault();
                }}
                onDrop={(e) => {
                  e.preventDefault();

                  const files = Array.from(e.dataTransfer.files);

                  setSelectedFiles((prev) => [
                    ...prev,
                    ...files.filter(
                      (file) =>
                        !prev.some(
                          (existing) =>
                            existing.name === file.name &&
                            existing.size === file.size
                        )
                    ),
                  ]);
                }}
              >
                <MdCloudUpload className="mx-auto text-5xl text-[#4338CA] mb-3" />

                <h3 className="text-base font-semibold text-[#1E1B4B]">
                  Drag & Drop Files Here
                </h3>

                <p className="text-sm text-gray-500 mt-2 mb-5">
                  Upload images, videos or PDFs
                </p>

                <input
                  id="service-ticket-upload"
                  type="file"
                  multiple
                  onChange={handleFileChange}
                  className="hidden"
                />

                <label
                  htmlFor="service-ticket-upload"
                  className="
                    inline-flex
                    items-center
                    gap-2
                    px-5
                    py-2.5
                    rounded-2xl
                    bg-gradient-to-r
                    from-[#312E81]
                    via-[#4338CA]
                    to-[#6366F1]
                    text-white
                    text-sm
                    font-semibold
                    shadow-md
                    hover:shadow-lg
                    hover:scale-[1.02]
                    transition-all
                    duration-300
                    cursor-pointer
                  "
                >
                  <MdCloudUpload className="text-lg" />
                  Browse Files
                </label>

                <p className="text-xs text-gray-500 mt-4">
                  Maximum file size: 150 MB
                </p>
              </div>

              {/* FILES */}
              {selectedFiles.length > 0 && (
                <div className="mt-5">
                  <h4 className="text-sm font-semibold text-[#1E1B4B] mb-3">
                    Selected Files ({selectedFiles.length})
                  </h4>

                  <div className="space-y-2 max-h-48 overflow-y-auto">
                    {selectedFiles.map((file, index) => (
                      <div
                        key={index}
                        className="
                          flex
                          items-center
                          justify-between
                          bg-gray-50
                          border
                          border-gray-100
                          rounded-xl
                          px-4
                          py-3
                        "
                      >
                        <div className="flex items-center gap-3">
                          <div
                            className="
                              w-10
                              h-10
                              rounded-xl
                              bg-indigo-100
                              text-indigo-600
                              flex
                              items-center
                              justify-center
                            "
                          >
                            {file.type.startsWith("video/") ? (
                                  <MdVideoLibrary className="text-lg" />
                                ) : file.type === "application/pdf" ? (
                                  <span className="text-sm font-bold">PDF</span>
                                ) : file.type.startsWith("image/") ? (
                                  <MdImage className="text-lg" />
                                ) : (
                                  <MdCloudUpload className="text-lg" />
                                )}
                          </div>

                          <div>
                            <p className="text-sm font-medium text-[#1E1B4B] break-all">
                              {file.name}
                            </p>

                            <p className="text-xs text-gray-500">
                              {(file.size / 1024 / 1024).toFixed(2)} MB
                            </p>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* ACTIONS */}
              <div className="flex flex-col sm:flex-row justify-end gap-3 mt-6">
                <button
                  className="
                    flex
                    items-center
                    justify-center
                    gap-2
                    px-5
                    py-3
                    rounded-2xl
                    border
                    border-gray-200
                    bg-white
                    text-gray-700
                    text-sm
                    font-semibold
                    hover:bg-gray-50
                    transition-all
                  "
                  onClick={handleCloseModal}
                >
                  <MdClose className="text-lg" />
                  Cancel
                </button>

                <button
                  className="
                    flex
                    items-center
                    justify-center
                    gap-2
                    px-5
                    py-3
                    rounded-2xl
                    bg-gradient-to-r
                    from-[#1E1B4B]
via-[#312E81]
to-[#4338CA]
                    text-white
                    text-sm
                    font-semibold
                    shadow-sm
                    hover:shadow-md
                    transition-all
                    min-w-[150px]
                  "
                  onClick={handleUpload}
                >
                  {loadingAssignImage ? (
                    <>
                      <FaSpinner className="animate-spin text-white" />
                      Uploading...
                    </>
                  ) : (
                    <>
                      <MdCloudUpload className="text-lg" />
                      Upload Files
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* IMAGE PREVIEW */}
      {selectedImageUrl && (
        <ImageModal imageUrl={selectedImageUrl} onClose={closeImageModal} />
      )}
    </>
  );
};
export default ServiceTicketImages;
